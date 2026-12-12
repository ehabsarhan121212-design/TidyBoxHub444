import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  CloudDownload,
  CloudUpload,
  ExternalLink,
  FileText,
  Folder,
  LogOut,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
} from '../engine/googleAuth';
import {
  deleteDriveFilesPermanently,
  DriveAuthError,
  importDriveFileToLocal,
  listDriveFiles,
  trashDriveFiles,
  uploadLocalFilesToDrive,
} from '../engine/googleDriveApi';
import { formatBytes } from '../engine/localIo';
import { DriveFileItem, VirtualFile } from '../types/tidybox';
import { GoogleSignInButton } from './GoogleSignInButton';

interface GoogleDriveViewProps {
  localFiles: VirtualFile[];
  dryRun: boolean;
  onImportToLocalWorkspace: (imported: VirtualFile[]) => void;
  onLog: (
    module: 'DRIVE',
    level: 'info' | 'success' | 'warn' | 'error' | 'dry-run',
    message: string
  ) => void;
}

interface PendingAction {
  type: 'trash' | 'delete' | 'upload';
  title: string;
  description: string;
  itemsSummary: string[];
  confirmLabel: string;
  destructive: boolean;
  execute: () => Promise<void>;
}

export const GoogleDriveView: React.FC<GoogleDriveViewProps> = ({
  localFiles,
  dryRun,
  onImportToLocalWorkspace,
  onLog,
}) => {
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [selectedDriveIds, setSelectedDriveIds] = useState<string[]>([]);
  const [folderStack, setFolderStack] = useState<Array<{ id: string; name: string }>>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'folders' | 'images' | 'docs'>('all');
  const [loadingList, setLoadingList] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [uploadFolderName, setUploadFolderName] = useState('TidyBoxHub_Organized');
  const [selectedUploadIds, setSelectedUploadIds] = useState<string[]>([]);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  const currentFolder = folderStack.length > 0 ? folderStack[folderStack.length - 1] : null;

  const fetchDriveList = useCallback(
    async (tokenOverride?: string, queryOverride?: string, folderIdOverride?: string | null) => {
      const token = tokenOverride || (await getAccessToken());
      if (!token) {
        setNeedsAuth(true);
        return;
      }

      setLoadingList(true);
      setErrorMsg(null);
      try {
        const items = await listDriveFiles(token, {
          query: queryOverride !== undefined ? queryOverride : searchQuery,
          folderId: folderIdOverride === undefined ? currentFolder?.id : folderIdOverride || undefined,
        });
        setDriveFiles(items);
        setSelectedDriveIds([]);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          clearAccessToken();
          setNeedsAuth(true);
        }
        const msg = err instanceof Error ? err.message : 'Failed to list Google Drive files.';
        setErrorMsg(msg);
        onLog('DRIVE', 'error', msg);
      } finally {
        setLoadingList(false);
      }
    },
    [searchQuery, currentFolder, onLog]
  );

  useEffect(() => {
    const unsub = initGoogleAuth(
      (authedUser, token) => {
        setUser(authedUser);
        if (token) {
          setNeedsAuth(false);
          void fetchDriveList(token);
        } else {
          setNeedsAuth(true);
        }
      },
      () => {
        setNeedsAuth(true);
      }
    );
    return () => unsub();
  }, [fetchDriveList]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setErrorMsg(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setNeedsAuth(false);
      onLog('DRIVE', 'success', `Signed in to Google Drive as ${result.user.email || 'user'}.`);
      await fetchDriveList(result.accessToken, '', null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setErrorMsg(msg);
      onLog('DRIVE', 'error', msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await googleSignOut();
    setUser(null);
    setNeedsAuth(true);
    setDriveFiles([]);
    setSelectedDriveIds([]);
    setFolderStack([]);
    onLog('DRIVE', 'info', 'Signed out from Google Drive and cleared in-memory token.');
  };

  const filteredDriveFiles = useMemo(() => {
    return driveFiles.filter((f) => {
      const isFolder = f.mimeType === 'application/vnd.google-apps.folder';
      if (typeFilter === 'folders') return isFolder;
      if (typeFilter === 'images') return f.mimeType.startsWith('image/');
      if (typeFilter === 'docs') return !isFolder && !f.mimeType.startsWith('image/');
      return true;
    });
  }, [driveFiles, typeFilter]);

  const toggleSelectDrive = (id: string) => {
    setSelectedDriveIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedDriveObjects = useMemo(
    () => driveFiles.filter((f) => selectedDriveIds.includes(f.id)),
    [driveFiles, selectedDriveIds]
  );

  const handleImportSelected = async () => {
    const token = await getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }

    const importable = selectedDriveObjects.filter(
      (f) => f.mimeType !== 'application/vnd.google-apps.folder'
    );
    if (importable.length === 0) {
      setErrorMsg('Select one or more files (folders cannot be imported as a single file).');
      return;
    }

    if (dryRun) {
      onLog(
        'DRIVE',
        'dry-run',
        `[DRY-RUN] Would download & locally index ${importable.length} Google Drive file(s): ${importable
          .map((f) => f.name)
          .join(', ')}.`
      );
      return;
    }

    setBusyAction(true);
    setErrorMsg(null);
    try {
      const imported: VirtualFile[] = [];
      for (const item of importable) {
        const local = await importDriveFileToLocal(token, item);
        imported.push(local);
      }
      onImportToLocalWorkspace(imported);
      onLog(
        'DRIVE',
        'success',
        `Imported ${imported.length} file(s) from Google Drive into local TidyBoxHub workbench for hashing, sorting, and encryption.`
      );
      setSelectedDriveIds([]);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearAccessToken();
        setNeedsAuth(true);
      }
      const msg = err instanceof Error ? err.message : 'Drive import failed.';
      setErrorMsg(msg);
      onLog('DRIVE', 'error', msg);
    } finally {
      setBusyAction(false);
    }
  };

  const requestTrashSelected = () => {
    if (selectedDriveObjects.length === 0) return;
    setPendingAction({
      type: 'trash',
      title: `Move ${selectedDriveObjects.length} file(s) to Google Drive Trash?`,
      description:
        'These items will be moved to your Google Drive trash. You can recover them from Drive Trash within 30 days.',
      itemsSummary: selectedDriveObjects.map((f) => f.name),
      confirmLabel: dryRun ? 'Simulate Move to Trash' : 'Move to Trash',
      destructive: true,
      execute: async () => {
        const token = await getAccessToken();
        if (!token) {
          setNeedsAuth(true);
          return;
        }
        const ids = selectedDriveObjects.map((f) => f.id);
        if (dryRun) {
          onLog(
            'DRIVE',
            'dry-run',
            `[DRY-RUN] Would move ${ids.length} Drive file(s) to trash: ${selectedDriveObjects
              .map((f) => f.name)
              .join(', ')}.`
          );
          return;
        }
        await trashDriveFiles(token, ids);
        onLog('DRIVE', 'warn', `Moved ${ids.length} Google Drive item(s) to trash.`);
        await fetchDriveList(token);
      },
    });
  };

  const requestDeletePermanent = () => {
    if (selectedDriveObjects.length === 0) return;
    setPendingAction({
      type: 'delete',
      title: `Permanently delete ${selectedDriveObjects.length} Google Drive item(s)?`,
      description:
        'This permanently deletes the selected files or folders from Google Drive and bypasses Drive Trash. This cannot be undone.',
      itemsSummary: selectedDriveObjects.map((f) => f.name),
      confirmLabel: dryRun ? 'Simulate Permanent Delete' : 'Delete Permanently',
      destructive: true,
      execute: async () => {
        const token = await getAccessToken();
        if (!token) {
          setNeedsAuth(true);
          return;
        }
        const ids = selectedDriveObjects.map((f) => f.id);
        if (dryRun) {
          onLog(
            'DRIVE',
            'dry-run',
            `[DRY-RUN] Would permanently delete ${ids.length} Drive file(s): ${selectedDriveObjects
              .map((f) => f.name)
              .join(', ')}.`
          );
          return;
        }
        await deleteDriveFilesPermanently(token, ids);
        onLog('DRIVE', 'warn', `Permanently deleted ${ids.length} Google Drive item(s).`);
        await fetchDriveList(token);
      },
    });
  };

  const requestUploadToDrive = () => {
    const chosen = localFiles.filter((f) => selectedUploadIds.includes(f.id));
    if (chosen.length === 0) return;

    const folderLabel = uploadFolderName.trim() || 'TidyBoxHub_Organized';
    setPendingAction({
      type: 'upload',
      title: `Upload ${chosen.length} local file(s) to Google Drive?`,
      description: `Files will be uploaded into the "${folderLabel}" folder in your Google Drive account.`,
      itemsSummary: chosen.map((f) => `${f.name} (${formatBytes(f.size)})`),
      confirmLabel: dryRun ? 'Simulate Drive Upload' : 'Confirm Upload',
      destructive: false,
      execute: async () => {
        const token = await getAccessToken();
        if (!token) {
          setNeedsAuth(true);
          return;
        }
        if (dryRun) {
          onLog(
            'DRIVE',
            'dry-run',
            `[DRY-RUN] Would upload ${chosen.length} file(s) to Google Drive folder "${folderLabel}".`
          );
          return;
        }
        const res = await uploadLocalFilesToDrive(token, chosen, folderLabel);
        onLog(
          'DRIVE',
          'success',
          `Uploaded ${res.uploadedNames.length} file(s) to Google Drive folder "${folderLabel}".`
        );
        setSelectedUploadIds([]);
        await fetchDriveList(token);
      },
    });
  };

  const confirmAndRunPending = async () => {
    if (!pendingAction) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      await pendingAction.execute();
      setPendingAction(null);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearAccessToken();
        setNeedsAuth(true);
      }
      const msg = err instanceof Error ? err.message : 'Google Drive operation failed.';
      setErrorMsg(msg);
      onLog('DRIVE', 'error', msg);
      setPendingAction(null);
    } finally {
      setBusyAction(false);
    }
  };

  if (needsAuth) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
        <div className="max-w-xl space-y-4">
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Connect Google Drive
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Sign in with your Google account to browse Drive files, import copies directly into
            TidyBoxHub&apos;s local deduplication, sorting, PDF, and AES-256-GCM vault pipeline, or
            upload organized results back to Drive. Your access token stays strictly in memory.
          </p>
          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400">
              {errorMsg}
            </div>
          )}
          <div className="pt-1">
            <GoogleSignInButton
              onClick={handleLogin}
              disabled={isLoggingIn}
              label={isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Account Bar */}
      <div className="rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Google Drive Bridge
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Signed in as{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {user?.email || user?.displayName || 'Google Account'}
              </span>{' '}
              · In-memory OAuth session
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void fetchDriveList()}
              disabled={loadingList || busyAction}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
              Refresh Drive
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400">
          {errorMsg}
        </div>
      )}

      {/* Drive Browser & Import/Delete Controls */}
      <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs">
              {folderStack.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextStack = folderStack.slice(0, -1);
                    setFolderStack(nextStack);
                    const parentId =
                      nextStack.length > 0 ? nextStack[nextStack.length - 1].id : null;
                    void fetchDriveList(undefined, undefined, parentId);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Up
                </button>
              )}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                My Drive{folderStack.map((f) => ` / ${f.name}`).join('')}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'folders', label: 'Folders' },
                    { id: 'images', label: 'Images' },
                    { id: 'docs', label: 'Docs & PDFs' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTypeFilter(tab.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      typeFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void fetchDriveList();
                }}
                className="relative"
              >
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Drive filename..."
                  className="w-52 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </form>
            </div>
          </div>

          {selectedDriveIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950">
              <span className="text-xs font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                {selectedDriveIds.length} Drive item(s) selected
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleImportSelected}
                  disabled={busyAction}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CloudDownload className="h-3.5 w-3.5" />
                  {dryRun ? 'Simulate Import to Local' : 'Import to Local Workbench'}
                </button>
                <button
                  type="button"
                  onClick={requestTrashSelected}
                  disabled={busyAction}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Move to Trash
                </button>
                <button
                  type="button"
                  onClick={requestDeletePermanent}
                  disabled={busyAction}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900 dark:bg-red-950/40 dark:text-red-400 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Permanently
                </button>
              </div>
            </div>
          )}
        </div>

        {loadingList ? (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="flex items-center justify-between px-4 py-3">
                <div className="h-4 w-56 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-4 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        ) : filteredDriveFiles.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            No files found in this Google Drive view.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <th className="w-10 px-4 py-2.5" />
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">MIME Type</th>
                  <th className="px-4 py-2.5 font-medium text-right">Size</th>
                  <th className="px-4 py-2.5 font-medium">Modified</th>
                  <th className="px-4 py-2.5 font-medium text-right">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredDriveFiles.map((item) => {
                  const isFolder = item.mimeType === 'application/vnd.google-apps.folder';
                  const checked = selectedDriveIds.includes(item.id);
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectDrive(item.id)}
                          aria-label={`Select ${item.name}`}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        {isFolder ? (
                          <button
                            type="button"
                            onClick={() => {
                              setFolderStack((prev) => [...prev, { id: item.id, name: item.name }]);
                              void fetchDriveList(undefined, undefined, item.id);
                            }}
                            className="inline-flex items-center gap-2 font-medium text-blue-700 hover:underline dark:text-blue-400 cursor-pointer"
                          >
                            <Folder className="h-4 w-4 shrink-0" />
                            <span>{item.name}</span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                            <FileText className="h-4 w-4 text-slate-400 shrink-0" />
                            <span className="truncate max-w-xs">{item.name}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {item.mimeType.replace('application/vnd.google-apps.', 'google-')}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {item.size ? formatBytes(Number(item.size)) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {item.modifiedTime
                          ? new Date(item.modifiedTime).toLocaleDateString()
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        {item.webViewLink && (
                          <a
                            href={item.webViewLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Upload Organized Local Files back to Google Drive */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 pb-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Upload Local Workspace Files to Google Drive
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select cleaned, merged, or deduplicated files from your local workbench to save into
              a Drive folder.
            </p>
          </div>
          <CloudUpload className="h-4 w-4 text-slate-400" />
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-12">
          <div className="max-h-48 space-y-1.5 overflow-y-auto lg:col-span-7">
            {localFiles.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Local workspace is empty.
              </div>
            ) : (
              localFiles.map((f) => (
                <label
                  key={f.id}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-800/60"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={selectedUploadIds.includes(f.id)}
                      onChange={() =>
                        setSelectedUploadIds((prev) =>
                          prev.includes(f.id) ? prev.filter((x) => x !== f.id) : [...prev, f.id]
                        )
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                      {f.path}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                    {formatBytes(f.size)}
                  </span>
                </label>
              ))
            )}
          </div>

          <div className="flex flex-col justify-between gap-3 lg:col-span-5">
            <div>
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Target Google Drive Folder Name
              </label>
              <input
                type="text"
                value={uploadFolderName}
                onChange={(e) => setUploadFolderName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <button
              type="button"
              onClick={requestUploadToDrive}
              disabled={selectedUploadIds.length === 0 || busyAction}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700 cursor-pointer"
            >
              <CloudUpload className="h-3.5 w-3.5" />
              Upload {selectedUploadIds.length} Selected File(s)
            </button>
          </div>
        </div>
      </div>

      {/* Explicit Confirmation Modal for Drive Mutations / Deletions */}
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className={`mt-0.5 h-5 w-5 shrink-0 ${
                  pendingAction.destructive
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-blue-600 dark:text-blue-400'
                }`}
              />
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {pendingAction.title}
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {pendingAction.description}
                </p>
              </div>
            </div>

            <div className="mt-4 max-h-40 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
              {pendingAction.itemsSummary.map((line, i) => (
                <div key={i} className="truncate py-0.5">
                  · {line}
                </div>
              ))}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                disabled={busyAction}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmAndRunPending}
                disabled={busyAction}
                className={`rounded-lg px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer ${
                  pendingAction.destructive
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {busyAction ? 'Processing...' : pendingAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
