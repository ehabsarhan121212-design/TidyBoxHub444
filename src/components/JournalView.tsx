import React from 'react';
import { Cloud, History, RotateCcw } from 'lucide-react';
import { CloudAuditEntry } from '../engine/firestoreSync';
import { formatTimestamp } from '../engine/localIo';
import { UndoEntry } from '../types/tidybox';

interface JournalViewProps {
  entries: UndoEntry[];
  cloudAuditEntries: CloudAuditEntry[];
  isSignedIn: boolean;
  onRestoreEntry: (id: string) => void;
  onClearJournal: () => void;
}

export const JournalView: React.FC<JournalViewProps> = ({
  entries,
  cloudAuditEntries,
  isSignedIn,
  onRestoreEntry,
  onClearJournal,
}) => {
  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Undo Journal &amp; Batch Restore
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Every mutating workspace batch records a transactional pre-operation snapshot enabling
              deterministic 1-click rollback.
            </p>
          </div>
          {entries.length > 0 && (
            <button
              type="button"
              onClick={onClearJournal}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Clear Journal
            </button>
          )}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {entries.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <History className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
              No transactional snapshots recorded yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Run a Deduplication purge, Smart Sort, Folder Flatten, Empty Dir Prune, or Vault
              seal with Dry-Run Mode disabled to create a rollback point.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {entry.description}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                      {entry.module}
                    </span>{' '}
                    · {formatTimestamp(entry.timestamp)} · {entry.affectedCount} file
                    {entry.affectedCount === 1 ? '' : 's'} in snapshot
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRestoreEntry(entry.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore Snapshot
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Synced Firestore Metadata Audit Trail */}
      <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Synced Firestore Operation Audit Trail
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Lightweight batch summaries synced to Firestore (zero raw file data)
            </p>
          </div>
          <Cloud className="h-4 w-4 text-slate-400" />
        </div>

        {!isSignedIn ? (
          <div className="px-6 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Sign in with Google from the sidebar or Google Drive module to sync batch audit logs to
            Firestore.
          </div>
        ) : cloudAuditEntries.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No Firestore audit records synced yet. Execute a batch operation while signed in.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {cloudAuditEntries.map((entry) => (
              <div key={entry.id} className="px-5 py-3">
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  {entry.description}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                    {entry.module}
                  </span>{' '}
                  · {formatTimestamp(entry.createdAtMs)} · {entry.affectedCount} file
                  {entry.affectedCount === 1 ? '' : 's'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
