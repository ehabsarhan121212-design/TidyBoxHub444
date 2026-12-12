import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  FileText,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatBytes, formatTimestamp, triggerBlobDownload } from '../engine/localIo';
import { VirtualFile } from '../types/tidybox';

interface WorkspaceViewProps {
  files: VirtualFile[];
  emptyDirs: string[];
  vaultCount: number;
  isBusy: boolean;
  onUploadFiles: (fileList: FileList) => void;
  onDropTransfer: (dt: DataTransfer) => void;
  onReloadSample: () => void;
  onExportZip: () => void;
  onClearWorkspace: () => void;
  onDeleteFile: (id: string) => void;
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  files,
  emptyDirs,
  vaultCount,
  isBusy,
  onUploadFiles,
  onDropTransfer,
  onReloadSample,
  onExportZip,
  onClearWorkspace,
  onDeleteFile,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'images' | 'pdfs' | 'docs'>('all');
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<VirtualFile | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const totalBytes = useMemo(() => files.reduce((acc, f) => acc + f.size, 0), [files]);

  const uniqueDirectories = useMemo(() => {
    const set = new Set<string>(emptyDirs);
    files.forEach((f) => {
      if (f.directory) set.add(f.directory);
    });
    return set.size;
  }, [files, emptyDirs]);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return files.filter((f) => {
      if (typeFilter === 'images' && !f.mimeType.startsWith('image/')) return false;
      if (typeFilter === 'pdfs' && f.extension !== 'pdf') return false;
      if (typeFilter === 'docs' && (f.mimeType.startsWith('image/') || f.extension === 'pdf'))
        return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.path.toLowerCase().includes(q) ||
        (f.sha256 || '').toLowerCase().includes(q)
      );
    });
  }, [files, search, typeFilter]);

  return (
    <div className="space-y-6">
      {/* Header & Ingestion Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer) {
            onDropTransfer(e.dataTransfer);
          }
        }}
        className={`rounded-lg border p-6 transition-colors ${
          isDragging
            ? 'border-blue-600 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30'
            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
        }`}
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Local File Workspace
            </h2>
            <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">
              Drop files or nested folders here to hash, deduplicate, sort, extract PDFs, and encrypt
              locally in your browser. Zero bytes ever leave your device.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUploadFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              webkitdirectory=""
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUploadFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isBusy}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Add Local Files
            </button>
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              disabled={isBusy}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Load Folder
            </button>
            <button
              type="button"
              onClick={onReloadSample}
              disabled={isBusy}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Load Sample Kit
            </button>
            <button
              type="button"
              onClick={onExportZip}
              disabled={files.length === 0 || isBusy}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Export ZIP
            </button>
          </div>
        </div>
      </div>

      {/* 4-Column Metric Strip */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Files</div>
          <div className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
            {files.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Indexed on-device
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Payload</div>
          <div className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
            {formatBytes(totalBytes)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            SHA-256 &amp; 8KB pre-hashed
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Directories</div>
          <div className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
            {uniqueDirectories}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {emptyDirs.length} empty folder{emptyDirs.length === 1 ? '' : 's'} tracked
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            AES-256-GCM Vault
          </div>
          <div className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
            {vaultCount}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Sealed items in IndexedDB
          </div>
        </div>
      </div>

      {/* Filter Toolbar & File Table */}
      <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                { id: 'all', label: 'All Files' },
                { id: 'images', label: 'Images' },
                { id: 'pdfs', label: 'PDFs' },
                { id: 'docs', label: 'Text & Data' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  typeFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter path, filename, or hash..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            {files.length > 0 && (
              <button
                type="button"
                onClick={onClearWorkspace}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-red-300 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-red-800 dark:hover:text-red-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        {filteredFiles.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <FolderPlus className="h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
              {files.length === 0 ? 'Workspace is empty' : 'No files match the current filter'}
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              {files.length === 0
                ? 'Load local files or folders from disk, or generate the built-in sample workspace to test deduplication, smart sorting, PDF tools, and encryption.'
                : 'Clear your search query or switch the file type tab above.'}
            </p>
            {files.length === 0 && (
              <button
                type="button"
                onClick={onReloadSample}
                className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                Load Sample Kit
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <th className="px-4 py-2.5 font-medium">File &amp; Local Path</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium text-right">Size</th>
                  <th className="px-4 py-2.5 font-medium">SHA-256 / dHash</th>
                  <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredFiles.map((file) => (
                  <tr
                    key={file.id}
                    onClick={() => setSelectedFile(file)}
                    className={`cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                      selectedFile?.id === file.id ? 'bg-blue-50/50 dark:bg-blue-950/20' : ''
                    }`}
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        {file.previewUrl ? (
                          <img
                            src={file.previewUrl}
                            alt={file.name}
                            referrerPolicy="no-referrer"
                            className="h-8 w-8 rounded border border-slate-200 object-cover dark:border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="flex h-8 w-8 items-center justify-center rounded border border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 shrink-0">
                            {file.mimeType.startsWith('image/') ? (
                              <ImageIcon className="h-4 w-4" />
                            ) : (
                              <FileText className="h-4 w-4" />
                            )}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                            {file.name}
                          </div>
                          <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {file.path}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      <span>.{file.extension || 'bin'}</span>
                      {file.width && file.height ? (
                        <span className="text-slate-400 tabular-nums">
                          {' '}
                          · {file.width}×{file.height}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {formatBytes(file.size)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      <div>sha256: {(file.sha256 || '').slice(0, 14)}…</div>
                      {file.dHash && <div>dHash: {file.dHash}</div>}
                    </td>
                    <td
                      className="px-4 py-2.5 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => triggerBlobDownload(file.data, file.name, file.mimeType)}
                          title="Download local copy"
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedFile?.id === file.id) setSelectedFile(null);
                            onDeleteFile(file.id);
                          }}
                          title="Remove from workspace"
                          className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Selected File Cryptographic & Metadata Inspector */}
      {selectedFile && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                File Fingerprint Inspector — {selectedFile.name}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {selectedFile.path} · {formatBytes(selectedFile.size)} · Modified{' '}
                {formatTimestamp(selectedFile.lastModified)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedFile(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <div className="space-y-2 font-mono text-xs lg:col-span-2">
              <div>
                <span className="text-slate-500 dark:text-slate-400">8KB Pre-Hash: </span>
                <span className="break-all text-slate-900 dark:text-slate-100">
                  {selectedFile.preHash8k || 'Not computed'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Full SHA-256: </span>
                <span className="break-all text-slate-900 dark:text-slate-100">
                  {selectedFile.sha256 || 'Not computed'}
                </span>
              </div>
              {selectedFile.dHash && (
                <div>
                  <span className="text-slate-500 dark:text-slate-400">64-bit dHash: </span>
                  <span className="text-slate-900 dark:text-slate-100">{selectedFile.dHash}</span>
                </div>
              )}
              {selectedFile.ocrText && (
                <div className="pt-2">
                  <div className="mb-1 font-sans text-xs font-medium text-slate-500 dark:text-slate-400">
                    Extracted Local Text / Optical Profile
                  </div>
                  <pre className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                    {selectedFile.ocrText}
                  </pre>
                </div>
              )}
            </div>
            {selectedFile.previewUrl && (
              <div className="flex items-center justify-center rounded border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                <img
                  src={selectedFile.previewUrl}
                  alt={selectedFile.name}
                  referrerPolicy="no-referrer"
                  className="max-h-44 rounded object-contain"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
