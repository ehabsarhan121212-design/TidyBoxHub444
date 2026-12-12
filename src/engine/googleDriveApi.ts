import { DriveFileItem, VirtualFile } from '../types/tidybox';
import { computeChunk8kHash, computeFullSha256 } from './hashing';
import { indexFileLocally } from './localAiSearch';
import { getExtension } from './localIo';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

export class DriveAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DriveAuthError';
  }
}

async function driveFetch(url: string, accessToken: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new DriveAuthError('Google Drive session expired. Please sign in again.');
  }

  if (!res.ok) {
    let detail = `Google Drive API error (${res.status})`;
    try {
      const json = await res.json();
      if (json?.error?.message) {
        detail = json.error.message;
      }
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(detail);
  }

  return res;
}

export async function listDriveFiles(
  accessToken: string,
  options?: { query?: string; folderId?: string; pageSize?: number }
): Promise<DriveFileItem[]> {
  const clauses: string[] = ['trashed = false'];
  if (options?.folderId) {
    clauses.push(`'${options.folderId.replace(/'/g, "\\'")}' in parents`);
  }
  if (options?.query && options.query.trim()) {
    const escaped = options.query.trim().replace(/'/g, "\\'");
    clauses.push(`name contains '${escaped}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: String(options?.pageSize || 100),
    orderBy: 'folder,modifiedTime desc',
    fields:
      'files(id,name,mimeType,size,modifiedTime,parents,md5Checksum,webViewLink)',
  });

  const res = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, accessToken);
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files || [];
}

function getExportTargetForGoogleWorkspaceMime(mimeType: string): {
  exportMime: string;
  extension: string;
} | null {
  switch (mimeType) {
    case 'application/vnd.google-apps.document':
      return { exportMime: 'application/pdf', extension: 'pdf' };
    case 'application/vnd.google-apps.spreadsheet':
      return { exportMime: 'text/csv', extension: 'csv' };
    case 'application/vnd.google-apps.presentation':
      return { exportMime: 'application/pdf', extension: 'pdf' };
    default:
      return null;
  }
}

/**
 * Downloads a file from Google Drive into a local VirtualFile and indexes it on-device
 * (8KB pre-hash, full SHA-256, 64-bit dHash if image, and OCR/vector index).
 */
export async function importDriveFileToLocal(
  accessToken: string,
  item: DriveFileItem
): Promise<VirtualFile> {
  if (item.mimeType === 'application/vnd.google-apps.folder') {
    throw new Error(`Cannot import folder "${item.name}" as a single file.`);
  }

  const exportTarget = getExportTargetForGoogleWorkspaceMime(item.mimeType);
  let url: string;
  let finalName = item.name;
  let finalMime = item.mimeType;

  if (exportTarget) {
    url = `${DRIVE_API}/files/${encodeURIComponent(item.id)}/export?mimeType=${encodeURIComponent(
      exportTarget.exportMime
    )}`;
    if (!finalName.toLowerCase().endsWith(`.${exportTarget.extension}`)) {
      finalName = `${finalName}.${exportTarget.extension}`;
    }
    finalMime = exportTarget.exportMime;
  } else {
    url = `${DRIVE_API}/files/${encodeURIComponent(item.id)}?alt=media`;
  }

  const res = await driveFetch(url, accessToken);
  const buffer = await res.arrayBuffer();
  const data = new Uint8Array(buffer);

  const preHash8k = await computeChunk8kHash(data);
  const sha256 = await computeFullSha256(data);
  const extension = getExtension(finalName);

  const base: VirtualFile = {
    id: `drive-${item.id}-${crypto.randomUUID().slice(0, 8)}`,
    name: finalName,
    path: `GoogleDrive/${finalName}`,
    directory: 'GoogleDrive',
    size: data.byteLength,
    mimeType: finalMime,
    extension,
    lastModified: item.modifiedTime ? new Date(item.modifiedTime).getTime() : Date.now(),
    data,
    preHash8k,
    sha256,
  };

  return indexFileLocally(base);
}

/**
 * Finds or creates a destination folder in Google Drive.
 */
async function ensureDriveFolder(accessToken: string, folderName: string): Promise<string> {
  const escaped = folderName.replace(/'/g, "\\'");
  const params = new URLSearchParams({
    q: `name = '${escaped}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    fields: 'files(id,name)',
    pageSize: '1',
  });
  const searchRes = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, accessToken);
  const searchJson = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchJson.files && searchJson.files.length > 0) {
    return searchJson.files[0].id;
  }

  const createRes = await driveFetch(`${DRIVE_API}/files`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

/**
 * Uploads local VirtualFiles into a specified Google Drive folder using multipart upload.
 */
export async function uploadLocalFilesToDrive(
  accessToken: string,
  files: VirtualFile[],
  targetFolderName: string
): Promise<{ folderId: string; uploadedNames: string[] }> {
  const folderId = await ensureDriveFolder(accessToken, targetFolderName.trim() || 'TidyBoxHub');
  const uploadedNames: string[] = [];

  for (const file of files) {
    const metadata = {
      name: file.name,
      parents: [folderId],
    };

    const boundary = `tidyboxhub_${crypto.randomUUID().replace(/-/g, '')}`;
    const metaPart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
      metadata
    )}\r\n`;
    const fileHeader = `--${boundary}\r\nContent-Type: ${
      file.mimeType || 'application/octet-stream'
    }\r\n\r\n`;
    const closing = `\r\n--${boundary}--`;

    const enc = new TextEncoder();
    const metaBytes = enc.encode(metaPart);
    const headerBytes = enc.encode(fileHeader);
    const closingBytes = enc.encode(closing);

    const body = new Uint8Array(
      metaBytes.length + headerBytes.length + file.data.length + closingBytes.length
    );
    let offset = 0;
    body.set(metaBytes, offset);
    offset += metaBytes.length;
    body.set(headerBytes, offset);
    offset += headerBytes.length;
    body.set(file.data, offset);
    offset += file.data.length;
    body.set(closingBytes, offset);

    await driveFetch(`${DRIVE_UPLOAD_API}/files?uploadType=multipart`, accessToken, {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    });
    uploadedNames.push(file.name);
  }

  return { folderId, uploadedNames };
}

/**
 * Moves selected Google Drive files to trash (after explicit user confirmation).
 */
export async function trashDriveFiles(accessToken: string, fileIds: string[]): Promise<void> {
  for (const id of fileIds) {
    await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(id)}`, accessToken, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
  }
}

/**
 * Permanently deletes selected Google Drive files (after explicit user confirmation).
 */
export async function deleteDriveFilesPermanently(
  accessToken: string,
  fileIds: string[]
): Promise<void> {
  for (const id of fileIds) {
    await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(id)}`, accessToken, {
      method: 'DELETE',
    });
  }
}
