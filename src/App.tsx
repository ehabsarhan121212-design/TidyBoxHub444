import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  Cloud,
  CopyCheck,
  Download,
  FileText,
  FolderKanban,
  FolderTree,
  HardDrive,
  History,
  Lock,
  LogOut,
  Menu,
  Moon,
  ShieldAlert,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { AiSearchView } from './components/AiSearchView';
import { CleanupView } from './components/CleanupView';
import { DedupView } from './components/DedupView';
import { GoogleDriveView } from './components/GoogleDriveView';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { JournalView } from './components/JournalView';
import { OperationsConsole } from './components/OperationsConsole';
import { PdfView } from './components/PdfView';
import { SortView } from './components/SortView';
import { VaultView } from './components/VaultView';
import { WorkspaceView } from './components/WorkspaceView';
import {
  buildDirectoryTree,
  executeDirectoryFlatten,
  planDirectoryFlatten,
} from './engine/cleanupEngine';
import {
  decryptVaultItem,
  deleteVaultItemFromDb,
  encryptFileToVault,
  loadVaultItemsFromDb,
  saveVaultItemToDb,
} from './engine/cryptoVault';
import { auth } from './engine/firebaseClient';
import {
  CloudAuditEntry,
  ensureAndLoadUserSettings,
  loadCloudAuditLogs,
  loadCloudSortRules,
  recordCloudAuditEntry,
  saveUserSettings,
  syncCloudSortRules,
} from './engine/firestoreSync';
import { googleSignIn, googleSignOut } from './engine/googleAuth';
import { computeChunk8kHash, computeFullSha256, runDeduplicationScan } from './engine/hashing';
import { indexFileLocally } from './engine/localAiSearch';
import {
  exportWorkspaceAsZip,
  formatBytes,
  ingestBrowserFiles,
  ingestDataTransfer,
  triggerBlobDownload,
} from './engine/localIo';
import { generateSampleWorkspace } from './engine/sampleWorkspace';
import { applySortPlan, DEFAULT_SORT_CONFIG, evaluateSortPlan } from './engine/sortEngine';
import {
  DuplicateGroup,
  LogEntry,
  ModuleId,
  SortConfig,
  UndoEntry,
  VaultItem,
  VirtualFile,
} from './types/tidybox';

const NAV_ITEMS: Array<{ id: ModuleId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'workspace', label: 'Workspace & Files', icon: FolderKanban },
  { id: 'drive', label: 'Google Drive', icon: HardDrive },
  { id: 'dedup', label: 'Deduplication', icon: CopyCheck },
  { id: 'sort', label: 'Smart Sorting', icon: FolderTree },
  { id: 'pdf', label: 'PDF Studio', icon: FileText },
  { id: 'cleanup', label: 'Directory Cleanup', icon: FolderTree },
  { id: 'ai', label: 'AI Search & OCR', icon: Sparkles },
  { id: 'vault', label: 'Encrypted Vault', icon: Lock },
  { id: 'journal', label: 'Undo Journal', icon: History },
];

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('workspace');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [dryRun, setDryRun] = useState(false);

  const [files, setFiles] = useState<VirtualFile[]>([]);
  const [emptyDirs, setEmptyDirs] = useState<string[]>([]);
  const [isBusy, setIsBusy] = useState(false);

  // Deduplication state
  const [dHashThreshold, setDHashThreshold] = useState(90);
  const [includePerceptual, setIncludePerceptual] = useState(true);
  const [dupGroups, setDupGroups] = useState<DuplicateGroup[]>([]);

  // Smart sorting state
  const [sortConfig, setSortConfig] = useState<SortConfig>(DEFAULT_SORT_CONFIG);

  // Vault & Journal & Console state
  const [vaultItems, setVaultItems] = useState<VaultItem[]>([]);
  const [undoJournal, setUndoJournal] = useState<UndoEntry[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  // Firebase Auth & Firestore Sync state
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudAuditEntries, setCloudAuditEntries] = useState<CloudAuditEntry[]>([]);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const hydratedCloudUidRef = useRef<string | null>(null);

  const appendLog = useCallback(
    (
      module: LogEntry['module'],
      level: LogEntry['level'],
      message: string
    ) => {
      const now = new Date();
      const timestamp = now.toTimeString().slice(0, 8);
      setLogs((prev) => [
        {
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp,
          module,
          level,
          message,
        },
        ...prev.slice(0, 199),
      ]);
    },
    []
  );

  const recordUndoSnapshot = useCallback(
    (
      module: UndoEntry['module'],
      description: string,
      affectedCount: number,
      prevFiles: VirtualFile[],
      prevEmptyDirs: string[]
    ) => {
      setUndoJournal((prev) => [
        {
          id: `undo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: Date.now(),
          module,
          description,
          affectedCount,
          previousFiles: prevFiles.map((f) => ({ ...f })),
          previousEmptyDirs: [...prevEmptyDirs],
        },
        ...prev.slice(0, 29),
      ]);
    },
    []
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const loadSampleWorkspace = useCallback(async () => {
    setIsBusy(true);
    try {
      const sample = await generateSampleWorkspace();
      setFiles(sample.files);
      setEmptyDirs(sample.emptyDirs);
      const scan = await runDeduplicationScan(sample.files, 90, true);
      setFiles(scan.updatedFiles);
      setDupGroups(scan.groups);
      appendLog(
        'SYSTEM',
        'success',
        `Initialized local sample workspace (${sample.files.length} files, ${sample.emptyDirs.length} empty dirs, ${scan.groups.length} duplicate clusters).`
      );
    } catch (err) {
      appendLog(
        'SYSTEM',
        'error',
        err instanceof Error ? err.message : 'Failed to initialize sample workspace.'
      );
    } finally {
      setIsBusy(false);
    }
  }, [appendLog]);

  useEffect(() => {
    void loadSampleWorkspace();
    void loadVaultItemsFromDb().then((items) => {
      setVaultItems(items);
      if (items.length > 0) {
        appendLog('VAULT', 'info', `Loaded ${items.length} AES-256-GCM item(s) from local IndexedDB.`);
      }
    });
  }, [loadSampleWorkspace, appendLog]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        hydratedCloudUidRef.current = null;
        setCloudAuditEntries([]);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) return;
    if (hydratedCloudUidRef.current === firebaseUser.uid) return;
    hydratedCloudUidRef.current = firebaseUser.uid;

    const uid = firebaseUser.uid;
    void (async () => {
      setIsSyncingCloud(true);
      try {
        const settings = await ensureAndLoadUserSettings(uid, {
          dHashThreshold,
          includePerceptual,
          unmatchedPolicy: sortConfig.unmatchedPolicy,
        });
        setDHashThreshold(settings.dHashThreshold);
        setIncludePerceptual(settings.includePerceptual);

        const cloudRules = await loadCloudSortRules(uid);
        setSortConfig((prev) => ({
          unmatchedPolicy: settings.unmatchedPolicy,
          rules: cloudRules.length > 0 ? cloudRules : prev.rules,
        }));

        const audits = await loadCloudAuditLogs(uid);
        setCloudAuditEntries(audits);
        appendLog(
          'SYSTEM',
          'success',
          `Synced Firestore preferences (${cloudRules.length} rule preset(s), ${audits.length} audit record(s)).`
        );
      } catch (err) {
        appendLog(
          'SYSTEM',
          'error',
          err instanceof Error ? err.message : 'Failed to sync Firestore settings.'
        );
      } finally {
        setIsSyncingCloud(false);
      }
    })();
  }, [authReady, firebaseUser, appendLog, dHashThreshold, includePerceptual, sortConfig.unmatchedPolicy]);

  // Debounced preference sync to Firestore (never writes on rapid slider drags)
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) return;
    if (hydratedCloudUidRef.current !== firebaseUser.uid) return;

    const timer = window.setTimeout(() => {
      void saveUserSettings(firebaseUser.uid, {
        dHashThreshold,
        includePerceptual,
        unmatchedPolicy: sortConfig.unmatchedPolicy,
      });
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [authReady, firebaseUser, dHashThreshold, includePerceptual, sortConfig.unmatchedPolicy]);

  const recordCloudAuditIfAuthed = useCallback(
    (
      module: CloudAuditEntry['module'],
      description: string,
      affectedCount: number
    ) => {
      if (!firebaseUser || !firebaseUser.emailVerified) return;
      void recordCloudAuditEntry(firebaseUser.uid, module, description, affectedCount).then(() =>
        loadCloudAuditLogs(firebaseUser.uid).then(setCloudAuditEntries)
      );
    },
    [firebaseUser]
  );

  const handleSaveCloudRules = async () => {
    if (!firebaseUser) return;
    setIsSyncingCloud(true);
    try {
      await syncCloudSortRules(firebaseUser.uid, sortConfig.rules);
      await saveUserSettings(firebaseUser.uid, {
        dHashThreshold,
        includePerceptual,
        unmatchedPolicy: sortConfig.unmatchedPolicy,
      });
      appendLog(
        'SORT',
        'success',
        `Synced ${sortConfig.rules.length} Smart Sorting rule(s) to Firestore.`
      );
    } catch (err) {
      appendLog('SORT', 'error', err instanceof Error ? err.message : 'Rule sync failed.');
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleUploadFiles = async (fileList: FileList) => {
    setIsBusy(true);
    try {
      const ingested = await ingestBrowserFiles(fileList);
      setFiles((prev) => {
        const next = [...prev, ...ingested];
        void runDeduplicationScan(next, dHashThreshold, includePerceptual).then((scan) => {
          setFiles(scan.updatedFiles);
          setDupGroups(scan.groups);
        });
        return next;
      });
      appendLog('SYSTEM', 'success', `Ingested ${ingested.length} local file(s) strictly on-device.`);
    } catch (err) {
      appendLog('SYSTEM', 'error', err instanceof Error ? err.message : 'File ingestion failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDropTransfer = async (dt: DataTransfer) => {
    setIsBusy(true);
    try {
      const { files: dropped, emptyDirs: droppedEmpty } = await ingestDataTransfer(dt);
      if (droppedEmpty.length > 0) {
        setEmptyDirs((prev) => Array.from(new Set([...prev, ...droppedEmpty])));
      }
      if (dropped.length > 0) {
        setFiles((prev) => {
          const next = [...prev, ...dropped];
          void runDeduplicationScan(next, dHashThreshold, includePerceptual).then((scan) => {
            setFiles(scan.updatedFiles);
            setDupGroups(scan.groups);
          });
          return next;
        });
      }
      appendLog(
        'SYSTEM',
        'success',
        `Dropped ${dropped.length} file(s) and ${droppedEmpty.length} empty directory(s) locally.`
      );
    } catch (err) {
      appendLog('SYSTEM', 'error', err instanceof Error ? err.message : 'Drop ingestion failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunDedupScan = async () => {
    setIsBusy(true);
    try {
      const result = await runDeduplicationScan(files, dHashThreshold, includePerceptual);
      setFiles(result.updatedFiles);
      setDupGroups(result.groups);
      appendLog(
        'DEDUP',
        'info',
        `Scanned ${result.stats.totalScanned} files · ${result.groups.length} duplicate cluster(s) found (threshold ${dHashThreshold}%).`
      );
    } catch (err) {
      appendLog('DEDUP', 'error', err instanceof Error ? err.message : 'Deduplication scan failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handlePurgeDuplicates = async (removeIds: string[], summary: string) => {
    if (removeIds.length === 0) return;
    if (dryRun) {
      appendLog('DEDUP', 'dry-run', `[DRY-RUN] ${summary} — no files modified.`);
      return;
    }

    const prevFiles = files;
    const prevEmpty = emptyDirs;
    const removeSet = new Set(removeIds);
    const nextFiles = files.filter((f) => !removeSet.has(f.id));

    recordUndoSnapshot('DEDUP', summary, removeIds.length, prevFiles, prevEmpty);
    setFiles(nextFiles);

    const rescan = await runDeduplicationScan(nextFiles, dHashThreshold, includePerceptual);
    setFiles(rescan.updatedFiles);
    setDupGroups(rescan.groups);
    appendLog('DEDUP', 'success', `${summary}.`);
    recordCloudAuditIfAuthed('DEDUP', summary, removeIds.length);
  };

  const handleExecuteSort = () => {
    const plan = evaluateSortPlan(files, sortConfig);
    const changed = plan.filter((p) => p.file.path !== p.destinationPath).length;

    if (dryRun) {
      appendLog(
        'SORT',
        'dry-run',
        `[DRY-RUN] Smart Sort would relocate ${changed} of ${files.length} file(s) across ${new Set(plan.map((p) => p.targetCategory)).size} categories.`
      );
      return;
    }

    recordUndoSnapshot(
      'SORT',
      `Smart Sort relocated ${changed} file(s) via JSON rules`,
      changed,
      files,
      emptyDirs
    );
    const nextFiles = applySortPlan(files, plan);
    setFiles(nextFiles);
    appendLog('SORT', 'success', `Smart Sort relocated ${changed} file(s) to target categories.`);
    recordCloudAuditIfAuthed('SORT', `Smart Sort relocated ${changed} file(s)`, changed);
  };

  const handleAddMergedPdf = async (name: string, bytes: Uint8Array, pageCount: number) => {
    recordUndoSnapshot(
      'PDF',
      `Added merged PDF ${name} (${pageCount} pages)`,
      1,
      files,
      emptyDirs
    );
    const preHash8k = await computeChunk8kHash(bytes);
    const sha256 = await computeFullSha256(bytes);
    const base: VirtualFile = {
      id: `file-${crypto.randomUUID()}`,
      name,
      path: `Legal_and_IDs/${name}`,
      directory: 'Legal_and_IDs',
      size: bytes.byteLength,
      mimeType: 'application/pdf',
      extension: 'pdf',
      lastModified: Date.now(),
      data: bytes,
      preHash8k,
      sha256,
    };
    const indexed = await indexFileLocally(base);
    setFiles((prev) => [indexed, ...prev]);
    appendLog(
      'PDF',
      'success',
      `Merged ${pageCount} pages into ${name} (${formatBytes(bytes.byteLength)}) and added to workspace.`
    );
  };

  const handleFlattenWorkspace = () => {
    const plan = planDirectoryFlatten(files);
    const movedCount = plan.filter((p) => p.oldPath !== p.newPath).length;
    if (movedCount === 0) return;

    if (dryRun) {
      appendLog(
        'CLEANUP',
        'dry-run',
        `[DRY-RUN] Would flatten ${movedCount} nested file(s) to root directory.`
      );
      return;
    }

    recordUndoSnapshot(
      'CLEANUP',
      `Flattened ${movedCount} nested file(s) to root`,
      movedCount,
      files,
      emptyDirs
    );

    // Track old directories as empty dirs after moving files out
    const oldDirs = Array.from(new Set(files.map((f) => f.directory).filter(Boolean)));
    const nextFiles = executeDirectoryFlatten(files, plan);
    setFiles(nextFiles);
    setEmptyDirs((prev) => Array.from(new Set([...prev, ...oldDirs])));
    appendLog('CLEANUP', 'success', `Flattened ${movedCount} nested file(s) to root.`);
  };

  const handlePruneEmptyDirs = () => {
    const treeInfo = buildDirectoryTree(files, emptyDirs);
    const count = treeInfo.emptyDirectories.length;
    if (count === 0) return;

    if (dryRun) {
      appendLog(
        'CLEANUP',
        'dry-run',
        `[DRY-RUN] Would recursively delete ${count} empty directory(s).`
      );
      return;
    }

    recordUndoSnapshot(
      'CLEANUP',
      `Pruned ${count} empty directory(s)`,
      count,
      files,
      emptyDirs
    );
    setEmptyDirs([]);
    appendLog('CLEANUP', 'success', `Recursively removed ${count} empty directory(s).`);
    recordCloudAuditIfAuthed('CLEANUP', `Pruned ${count} empty directory(s)`, count);
  };

  const handleReindexAi = async () => {
    setIsBusy(true);
    try {
      const updated: VirtualFile[] = [];
      for (const f of files) {
        updated.push(await indexFileLocally(f));
      }
      setFiles(updated);
      appendLog('AI', 'success', `Rebuilt local OCR & semantic vector index across ${updated.length} file(s).`);
    } finally {
      setIsBusy(false);
    }
  };

  const handleEncryptFiles = async (
    fileIds: string[],
    passphrase: string,
    removeOriginals: boolean
  ) => {
    const targets = files.filter((f) => fileIds.includes(f.id));
    if (targets.length === 0) return;

    if (dryRun) {
      appendLog(
        'VAULT',
        'dry-run',
        `[DRY-RUN] Would encrypt ${targets.length} file(s) with AES-256-GCM.`
      );
      return;
    }

    const newlySealed: VaultItem[] = [];
    for (const file of targets) {
      const item = await encryptFileToVault(file, passphrase);
      await saveVaultItemToDb(item);
      newlySealed.push(item);
    }

    setVaultItems((prev) => [...newlySealed, ...prev]);
    if (removeOriginals) {
      recordUndoSnapshot(
        'VAULT',
        `Encrypted & removed ${targets.length} plaintext file(s) to AES-256-GCM vault`,
        targets.length,
        files,
        emptyDirs
      );
      const removeSet = new Set(fileIds);
      setFiles((prev) => prev.filter((f) => !removeSet.has(f.id)));
    }
    appendLog(
      'VAULT',
      'success',
      `Encrypted ${newlySealed.length} file(s) via PBKDF2 + AES-256-GCM and saved to local IndexedDB.`
    );
  };

  const handleDecryptToWorkspace = async (item: VaultItem, passphrase: string) => {
    const plain = await decryptVaultItem(item, passphrase);
    const parts = item.originalPath.split('/');
    parts.pop();
    const directory = parts.join('/');
    const ext = item.originalName.split('.').pop()?.toLowerCase() || '';
    const preHash8k = await computeChunk8kHash(plain);
    const sha256 = await computeFullSha256(plain);

    const restored = await indexFileLocally({
      id: `file-${crypto.randomUUID()}`,
      name: item.originalName,
      path: item.originalPath,
      directory,
      size: plain.byteLength,
      mimeType: item.mimeType,
      extension: ext,
      lastModified: Date.now(),
      data: plain,
      preHash8k,
      sha256,
    });

    setFiles((prev) => [restored, ...prev]);
    appendLog('VAULT', 'success', `Decrypted ${item.originalName} back to local workspace.`);
  };

  const handleDecryptDownload = async (item: VaultItem, passphrase: string) => {
    const plain = await decryptVaultItem(item, passphrase);
    triggerBlobDownload(plain, item.originalName, item.mimeType);
    appendLog('VAULT', 'success', `Decrypted & exported ${item.originalName} locally.`);
  };

  const handleDeleteVaultItem = async (id: string) => {
    await deleteVaultItemFromDb(id);
    setVaultItems((prev) => prev.filter((i) => i.id !== id));
    appendLog('VAULT', 'warn', `Deleted encrypted vault entry ${id} from local IndexedDB.`);
  };

  const handleRestoreUndo = async (id: string) => {
    const entry = undoJournal.find((e) => e.id === id);
    if (!entry) return;
    setFiles(entry.previousFiles);
    setEmptyDirs(entry.previousEmptyDirs);
    setUndoJournal((prev) => prev.filter((e) => e.id !== id));

    const rescan = await runDeduplicationScan(
      entry.previousFiles,
      dHashThreshold,
      includePerceptual
    );
    setFiles(rescan.updatedFiles);
    setDupGroups(rescan.groups);
    appendLog('UNDO', 'success', `Rolled back snapshot: ${entry.description}.`);
  };

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeModule) || NAV_ITEMS[0];

  const getNavBadgeCount = (id: ModuleId): number | null => {
    switch (id) {
      case 'workspace':
        return files.length;
      case 'dedup':
        return dupGroups.length;
      case 'vault':
        return vaultItems.length;
      case 'journal':
        return undoJournal.length;
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:flex">
          <div className="flex h-14 items-center border-b border-slate-200 px-5 dark:border-slate-800">
            <span className="font-semibold tracking-tight text-base text-slate-900 dark:text-slate-100 whitespace-nowrap">
              TidyBoxHub
            </span>
          </div>

          <nav className="flex-1 space-y-1 p-3">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeModule === item.id;
              const count = getNavBadgeCount(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveModule(item.id)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5 whitespace-nowrap">
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </span>
                  {count !== null && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'text-slate-200' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 space-y-3">
            <div>
              <div className="font-medium text-slate-700 dark:text-slate-300">
                100% Local-First Files
              </div>
              <div className="mt-0.5 leading-relaxed">
                WebCrypto SHA-256 &amp; AES-256-GCM · Canvas 64-bit dHash · Local PDF &amp; OCR
              </div>
            </div>

            <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
              {firebaseUser ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                      <Cloud className="h-3.5 w-3.5 shrink-0" />
                      Firestore Sync Active
                    </span>
                    <button
                      type="button"
                      onClick={() => void googleSignOut()}
                      title="Sign out"
                      className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {firebaseUser.email || firebaseUser.uid}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="font-medium text-slate-700 dark:text-slate-300">
                    Sync Rules &amp; Audit Logs
                  </div>
                  <GoogleSignInButton
                    onClick={() => void googleSignIn()}
                    label="Sign in with Google"
                  />
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-950/60"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 flex w-64 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
                <span className="font-semibold text-base text-slate-900 dark:text-slate-100">
                  TidyBoxHub
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="flex-1 space-y-1 p-3">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveModule(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-medium ${
                        active
                          ? 'bg-slate-900 text-white dark:bg-blue-600'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            </aside>
          </div>
        )}

        {/* Main Content Area */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Bar */}
          <header className="flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900 sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden cursor-pointer"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2 truncate text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-slate-900 dark:text-slate-100">TidyBoxHub</span>
                <span aria-hidden="true">/</span>
                <span className="truncate">{activeNavMeta.label}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {/* Dry-Run Safety Mode Switch */}
              <button
                type="button"
                onClick={() => {
                  const next = !dryRun;
                  setDryRun(next);
                  appendLog(
                    'SYSTEM',
                    next ? 'dry-run' : 'info',
                    next
                      ? 'Dry-Run Mode enabled: operations simulate without modifying files.'
                      : 'Dry-Run Mode disabled: operations mutate local workspace with Undo Journal snapshots.'
                  );
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  dryRun
                    ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                {dryRun ? 'Dry-Run: ON' : 'Dry-Run: OFF'}
              </button>

              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                aria-label="Toggle color theme"
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => exportWorkspaceAsZip(files, emptyDirs)}
                disabled={files.length === 0}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Export ZIP
              </button>
            </div>
          </header>

          {/* Dry-Run Notice Banner when active */}
          {dryRun && (
            <div className="border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
              Dry-Run Simulation Mode is active — deduplication purges, smart sorting, folder
              cleanup, and vault sealing will preview deltas in the console without mutating your
              files.
            </div>
          )}

          {/* Active Module Viewport + Operations Console */}
          <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-4 sm:p-6">
            <div className="flex-1">
              {activeModule === 'workspace' && (
                <WorkspaceView
                  files={files}
                  emptyDirs={emptyDirs}
                  vaultCount={vaultItems.length}
                  isBusy={isBusy}
                  onUploadFiles={handleUploadFiles}
                  onDropTransfer={handleDropTransfer}
                  onReloadSample={loadSampleWorkspace}
                  onExportZip={() => exportWorkspaceAsZip(files, emptyDirs)}
                  onClearWorkspace={() => {
                    recordUndoSnapshot(
                      'CLEANUP',
                      `Cleared entire workspace (${files.length} files)`,
                      files.length,
                      files,
                      emptyDirs
                    );
                    setFiles([]);
                    setEmptyDirs([]);
                    setDupGroups([]);
                    appendLog('SYSTEM', 'warn', 'Cleared workspace (Undo snapshot preserved).');
                  }}
                  onDeleteFile={(id) => {
                    const target = files.find((f) => f.id === id);
                    if (!target) return;
                    recordUndoSnapshot(
                      'CLEANUP',
                      `Removed ${target.name}`,
                      1,
                      files,
                      emptyDirs
                    );
                    setFiles((prev) => prev.filter((f) => f.id !== id));
                    appendLog('SYSTEM', 'info', `Removed ${target.path} from workspace.`);
                  }}
                />
              )}

              {activeModule === 'drive' && (
                <GoogleDriveView
                  localFiles={files}
                  dryRun={dryRun}
                  onImportToLocalWorkspace={(imported) => {
                    recordUndoSnapshot(
                      'CLEANUP',
                      `Imported ${imported.length} file(s) from Google Drive`,
                      imported.length,
                      files,
                      emptyDirs
                    );
                    setFiles((prev) => {
                      const next = [...imported, ...prev];
                      void runDeduplicationScan(next, dHashThreshold, includePerceptual).then(
                        (scan) => {
                          setFiles(scan.updatedFiles);
                          setDupGroups(scan.groups);
                        }
                      );
                      return next;
                    });
                  }}
                  onLog={appendLog}
                />
              )}

              {activeModule === 'dedup' && (
                <DedupView
                  files={files}
                  groups={dupGroups}
                  dHashThreshold={dHashThreshold}
                  includePerceptual={includePerceptual}
                  dryRun={dryRun}
                  isScanning={isBusy}
                  onThresholdChange={setDHashThreshold}
                  onTogglePerceptual={setIncludePerceptual}
                  onRunScan={handleRunDedupScan}
                  onPurgeDuplicates={handlePurgeDuplicates}
                />
              )}

              {activeModule === 'sort' && (
                <SortView
                  files={files}
                  config={sortConfig}
                  dryRun={dryRun}
                  isSignedIn={Boolean(firebaseUser)}
                  isSavingCloud={isSyncingCloud}
                  onChangeConfig={setSortConfig}
                  onExecuteSort={handleExecuteSort}
                  onSaveCloudRules={handleSaveCloudRules}
                />
              )}

              {activeModule === 'pdf' && (
                <PdfView
                  files={files}
                  dryRun={dryRun}
                  onAddMergedPdf={handleAddMergedPdf}
                  onLog={appendLog}
                />
              )}

              {activeModule === 'cleanup' && (
                <CleanupView
                  files={files}
                  emptyDirs={emptyDirs}
                  dryRun={dryRun}
                  onFlattenWorkspace={handleFlattenWorkspace}
                  onPruneEmptyDirs={handlePruneEmptyDirs}
                />
              )}

              {activeModule === 'ai' && (
                <AiSearchView
                  files={files}
                  isIndexing={isBusy}
                  onReindexAll={handleReindexAi}
                />
              )}

              {activeModule === 'vault' && (
                <VaultView
                  files={files}
                  vaultItems={vaultItems}
                  dryRun={dryRun}
                  onEncryptFiles={handleEncryptFiles}
                  onDecryptToWorkspace={handleDecryptToWorkspace}
                  onDecryptDownload={handleDecryptDownload}
                  onDeleteVaultItem={handleDeleteVaultItem}
                />
              )}

              {activeModule === 'journal' && (
                <JournalView
                  entries={undoJournal}
                  cloudAuditEntries={cloudAuditEntries}
                  isSignedIn={Boolean(firebaseUser)}
                  onRestoreEntry={handleRestoreUndo}
                  onClearJournal={() => setUndoJournal([])}
                />
              )}
            </div>

            <OperationsConsole logs={logs} onClearLogs={() => setLogs([])} />
          </main>
        </div>
      </div>
    </div>
  );
}
