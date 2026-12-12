import React, { useState } from 'react';
import { Download, Eye, EyeOff, KeyRound, Lock, ShieldCheck, Trash2, Unlock } from 'lucide-react';
import { formatBytes, formatTimestamp } from '../engine/localIo';
import { VaultItem, VirtualFile } from '../types/tidybox';

interface VaultViewProps {
  files: VirtualFile[];
  vaultItems: VaultItem[];
  dryRun: boolean;
  onEncryptFiles: (fileIds: string[], passphrase: string, removeOriginals: boolean) => Promise<void>;
  onDecryptToWorkspace: (item: VaultItem, passphrase: string) => Promise<void>;
  onDecryptDownload: (item: VaultItem, passphrase: string) => Promise<void>;
  onDeleteVaultItem: (id: string) => Promise<void>;
}

export const VaultView: React.FC<VaultViewProps> = ({
  files,
  vaultItems,
  dryRun,
  onEncryptFiles,
  onDecryptToWorkspace,
  onDecryptDownload,
  onDeleteVaultItem,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [passphrase, setPassphrase] = useState('');
  const [unlockPassphrase, setUnlockPassphrase] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [removeOriginals, setRemoveOriginals] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSeal = async () => {
    setErrorMsg(null);
    if (selectedIds.length === 0) return;
    if (passphrase.length < 4) {
      setErrorMsg('Enter a vault passphrase of at least 4 characters.');
      return;
    }
    setBusy(true);
    try {
      await onEncryptFiles(selectedIds, passphrase, removeOriginals);
      if (!dryRun) {
        setSelectedIds([]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Encryption failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async (item: VaultItem, downloadOnly: boolean) => {
    setErrorMsg(null);
    if (!unlockPassphrase) {
      setErrorMsg('Enter your master vault passphrase below to decrypt items.');
      return;
    }
    setBusy(true);
    try {
      if (downloadOnly) {
        await onDecryptDownload(item, unlockPassphrase);
      } else {
        await onDecryptToWorkspace(item, unlockPassphrase);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Decryption failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Encrypted Local Vault (AES-256-GCM)
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Seal sensitive IDs, NDAs, and tax records strictly on-device using PBKDF2-SHA256
              (100,000 iterations) and authenticated AES-256-GCM encryption stored in local
              IndexedDB.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
            <ShieldCheck className="h-4 w-4" />
            <span>Zero Cloud Key Escrow</span>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400">
          {errorMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Seal Files into Vault */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Encrypt Workspace Files
            </h3>
            <Lock className="h-4 w-4 text-slate-400" />
          </div>

          <div className="mt-4 max-h-60 space-y-1.5 overflow-y-auto">
            {files.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No unencrypted files currently in active workspace.
              </div>
            ) : (
              files.map((f) => (
                <label
                  key={f.id}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-800/50"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(f.id)}
                      onChange={() => toggleSelect(f.id)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                      {f.name}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    {formatBytes(f.size)}
                  </span>
                </label>
              ))
            )}
          </div>

          <div className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div>
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Encryption Passphrase
              </label>
              <div className="relative mt-1">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPass ? 'text' : 'password'}
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Enter master passphrase..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-9 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={removeOriginals}
                onChange={(e) => setRemoveOriginals(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Remove plaintext copies from active workspace after sealing
            </label>

            <button
              type="button"
              onClick={handleSeal}
              disabled={selectedIds.length === 0 || busy}
              className="w-full rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              {dryRun
                ? `Simulate AES-256-GCM Seal (${selectedIds.length} selected)`
                : `Encrypt & Seal (${selectedIds.length})`}
            </button>
          </div>
        </div>

        {/* Sealed Vault Items */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              Sealed Vault Entries ({vaultItems.length})
            </h3>
            <Unlock className="h-4 w-4 text-slate-400" />
          </div>

          <div className="mt-4">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Decryption Passphrase
            </label>
            <input
              type={showPass ? 'text' : 'password'}
              value={unlockPassphrase}
              onChange={(e) => setUnlockPassphrase(e.target.value)}
              placeholder="Enter passphrase to unlock sealed entries..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="mt-4 max-h-72 space-y-2.5 overflow-y-auto">
            {vaultItems.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                No encrypted items in local IndexedDB vault yet.
              </div>
            ) : (
              vaultItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {item.originalName}.tbhvault
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        Ciphertext: {formatBytes(item.ciphertext.byteLength)} · Sealed{' '}
                        {formatTimestamp(item.encryptedAt)}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
                        IV: {item.ivHex} · Salt: {item.saltHex.slice(0, 12)}…
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleUnlock(item, false)}
                        disabled={busy}
                        title="Decrypt back into active workspace"
                        className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUnlock(item, true)}
                        disabled={busy}
                        title="Decrypt and download directly"
                        className="rounded border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteVaultItem(item.id)}
                        disabled={busy}
                        title="Delete permanently from IndexedDB"
                        className="rounded border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-red-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
