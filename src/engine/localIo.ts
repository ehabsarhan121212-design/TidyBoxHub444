import JSZip from 'jszip';
import { VirtualFile } from '../types/tidybox';
import { computeChunk8kHash, computeFullSha256 } from './hashing';
import { indexFileLocally } from './localAiSearch';

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const value = bytes / Math.pow(k, i);
  return `${value >= 10 || i === 0 ? value.toFixed(0) : value.toFixed(1)} ${sizes[i]}`;
}

export function formatTimestamp(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx > 0 ? filename.slice(idx + 1).toLowerCase() : '';
}

export async function ingestBrowserFiles(fileList: FileList | File[]): Promise<VirtualFile[]> {
  const arr = Array.from(fileList);
  const results: VirtualFile[] = [];

  for (const rawFile of arr) {
    const buffer = await rawFile.arrayBuffer();
    const data = new Uint8Array(buffer);
    const relPath =
      (rawFile as File & { webkitRelativePath?: string }).webkitRelativePath || rawFile.name;
    const normalizedPath = relPath.replace(/^\/+/, '');
    const parts = normalizedPath.split('/');
    const name = parts.pop() || rawFile.name;
    const directory = parts.join('/');
    const extension = getExtension(name);
    const mimeType = rawFile.type || inferMimeFromExt(extension);

    const preHash8k = await computeChunk8kHash(data);
    const sha256 = await computeFullSha256(data);

    const base: VirtualFile = {
      id: `file-${crypto.randomUUID()}`,
      name,
      path: normalizedPath,
      directory,
      size: rawFile.size,
      mimeType,
      extension,
      lastModified: rawFile.lastModified || Date.now(),
      data,
      preHash8k,
      sha256,
    };

    const indexed = await indexFileLocally(base);
    results.push(indexed);
  }

  return results;
}

export async function ingestDataTransfer(dt: DataTransfer): Promise<{
  files: VirtualFile[];
  emptyDirs: string[];
}> {
  const items = Array.from(dt.items || []);
  const collectedFiles: Array<{ file: File; path: string }> = [];
  const emptyDirs: string[] = [];

  const traverseEntry = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      await new Promise<void>((resolve) => {
        fileEntry.file(
          (f) => {
            collectedFiles.push({ file: f, path: prefix ? `${prefix}/${f.name}` : f.name });
            resolve();
          },
          () => resolve()
        );
      });
    } else if (entry.isDirectory) {
      const dirEntry = entry as FileSystemDirectoryEntry;
      const reader = dirEntry.createReader();
      const entries: FileSystemEntry[] = [];
      const readAll = async (): Promise<void> => {
        const batch = await new Promise<FileSystemEntry[]>((resolve) => {
          reader.readEntries(
            (res) => resolve(res),
            () => resolve([])
          );
        });
        if (batch.length > 0) {
          entries.push(...batch);
          await readAll();
        }
      };
      await readAll();
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entries.length === 0) {
        emptyDirs.push(nextPrefix);
      } else {
        for (const child of entries) {
          await traverseEntry(child, nextPrefix);
        }
      }
    }
  };

  const hasWebkitEntry = items.some((i) => typeof i.webkitGetAsEntry === 'function');
  if (hasWebkitEntry) {
    for (const item of items) {
      const entry = item.webkitGetAsEntry();
      if (entry) {
        await traverseEntry(entry, '');
      }
    }
  } else if (dt.files) {
    for (const f of Array.from(dt.files)) {
      collectedFiles.push({ file: f, path: f.name });
    }
  }

  const outFiles: VirtualFile[] = [];
  for (const item of collectedFiles) {
    const buffer = await item.file.arrayBuffer();
    const data = new Uint8Array(buffer);
    const normalizedPath = item.path.replace(/^\/+/, '');
    const parts = normalizedPath.split('/');
    const name = parts.pop() || item.file.name;
    const directory = parts.join('/');
    const extension = getExtension(name);
    const mimeType = item.file.type || inferMimeFromExt(extension);
    const preHash8k = await computeChunk8kHash(data);
    const sha256 = await computeFullSha256(data);

    const indexed = await indexFileLocally({
      id: `file-${crypto.randomUUID()}`,
      name,
      path: normalizedPath,
      directory,
      size: item.file.size,
      mimeType,
      extension,
      lastModified: item.file.lastModified || Date.now(),
      data,
      preHash8k,
      sha256,
    });
    outFiles.push(indexed);
  }

  return { files: outFiles, emptyDirs };
}

function inferMimeFromExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'pdf':
      return 'application/pdf';
    case 'txt':
    case 'md':
    case 'log':
      return 'text/plain';
    case 'json':
      return 'application/json';
    case 'csv':
      return 'text/csv';
    default:
      return 'application/octet-stream';
  }
}

export function triggerBlobDownload(bytes: Uint8Array, filename: string, mimeType: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportWorkspaceAsZip(files: VirtualFile[], emptyDirs: string[]): Promise<void> {
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.path, file.data);
  }
  for (const dir of emptyDirs) {
    zip.folder(dir);
  }
  const blob = await zip.generateAsync({ type: 'uint8array' });
  triggerBlobDownload(blob, 'TidyBoxHub_Organized_Workspace.zip', 'application/zip');
}
