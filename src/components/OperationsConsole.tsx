import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Download, Terminal, Trash2 } from 'lucide-react';
import { triggerBlobDownload } from '../engine/localIo';
import { LogEntry } from '../types/tidybox';

interface OperationsConsoleProps {
  logs: LogEntry[];
  onClearLogs: () => void;
}

export const OperationsConsole: React.FC<OperationsConsoleProps> = ({ logs, onClearLogs }) => {
  const [expanded, setExpanded] = useState(true);
  const [moduleFilter, setModuleFilter] = useState<string>('ALL');

  const visibleLogs =
    moduleFilter === 'ALL' ? logs : logs.filter((entry) => entry.module === moduleFilter);

  const levelColor = (level: LogEntry['level']) => {
    switch (level) {
      case 'success':
        return 'text-emerald-600 dark:text-emerald-400';
      case 'warn':
      case 'dry-run':
        return 'text-amber-600 dark:text-amber-400';
      case 'error':
        return 'text-red-600 dark:text-red-400';
      default:
        return 'text-slate-600 dark:text-slate-400';
    }
  };

  const handleExportLog = () => {
    const content = logs
      .map((l) => `[${l.timestamp}] [${l.module}] [${l.level.toUpperCase()}] ${l.message}`)
      .join('\n');
    triggerBlobDownload(
      new TextEncoder().encode(content),
      `tidyboxhub-operations-${Date.now()}.log`,
      'text/plain;charset=utf-8'
    );
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer"
        >
          <Terminal className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          <span>Live Operations Console</span>
          <span className="font-mono font-normal text-slate-500 dark:text-slate-400 tabular-nums">
            ({logs.length})
          </span>
          {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {expanded && (
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              aria-label="Filter console logs by module"
              className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
            >
              <option value="ALL">All Modules</option>
              <option value="SYSTEM">SYSTEM</option>
              <option value="DRIVE">DRIVE</option>
              <option value="DEDUP">DEDUP</option>
              <option value="SORT">SORT</option>
              <option value="PDF">PDF</option>
              <option value="CLEANUP">CLEANUP</option>
              <option value="AI">AI</option>
              <option value="VAULT">VAULT</option>
              <option value="UNDO">UNDO</option>
            </select>
          )}
          <button
            type="button"
            onClick={handleExportLog}
            disabled={logs.length === 0}
            title="Download operations log"
            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="h-3 w-3" />
            Export Log
          </button>
          <button
            type="button"
            onClick={onClearLogs}
            disabled={logs.length === 0}
            title="Clear console output"
            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
            Clear
          </button>
        </div>
      </div>

      {expanded && (
        <div className="max-h-48 overflow-y-auto bg-slate-50 px-4 py-2.5 font-mono text-[11px] dark:bg-slate-950">
          {visibleLogs.length === 0 ? (
            <div className="py-4 text-center text-slate-400">
              No operation entries matching filter.
            </div>
          ) : (
            <div className="space-y-1">
              {visibleLogs.map((entry) => (
                <div key={entry.id} className="flex items-start gap-2.5 leading-relaxed">
                  <span className="text-slate-400 tabular-nums shrink-0">{entry.timestamp}</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                    [{entry.module}]
                  </span>
                  <span className={`${levelColor(entry.level)} break-words`}>{entry.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
