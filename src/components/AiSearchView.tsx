import React, { useMemo, useState } from 'react';
import { FileSearch, RefreshCw, Search, Sparkles } from 'lucide-react';
import { formatBytes } from '../engine/localIo';
import { searchSemanticLocally } from '../engine/localAiSearch';
import { VirtualFile } from '../types/tidybox';

interface AiSearchViewProps {
  files: VirtualFile[];
  isIndexing: boolean;
  onReindexAll: () => void;
}

const SAMPLE_QUERIES = [
  'receipt tax invoice',
  'warm sunset landscape',
  'signed legal contract',
  'passport identity card',
  'dark concrete architecture',
];

export const AiSearchView: React.FC<AiSearchViewProps> = ({
  files,
  isIndexing,
  onReindexAll,
}) => {
  const [query, setQuery] = useState('');
  const [inspectFileId, setInspectFileId] = useState<string>('');

  const results = useMemo(() => searchSemanticLocally(files, query), [files, query]);

  const inspectedFile = useMemo(
    () => files.find((f) => f.id === inspectFileId) || results[0]?.file || null,
    [files, inspectFileId, results]
  );

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              On-Device AI Search &amp; Local OCR
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              100% local optical text indexing (PDF UTF-8 + PNG OCR metadata) paired with
              client-side CLIP-style visual &amp; semantic vector ranking. Zero external AI calls.
            </p>
          </div>
          <button
            type="button"
            onClick={onReindexAll}
            disabled={files.length === 0 || isIndexing}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isIndexing ? 'animate-spin' : ''}`} />
            {isIndexing ? 'Indexing Locally...' : 'Rebuild Local OCR & Vector Index'}
          </button>
        </div>

        {/* Semantic Query Bar */}
        <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Search by concept, visual mood, or OCR content (e.g., "warm sunset landscape" or "invoice #MH-2026")...'
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Quick concepts:</span>
            {SAMPLE_QUERIES.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setQuery(q)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                {q}
              </button>
            ))}
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 cursor-pointer"
              >
                Reset query
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Results & OCR Inspector Split */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              Ranked Local Matches ({results.length})
            </h3>
          </div>
          {results.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <FileSearch className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                No matching semantic or OCR signals
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Try broader concepts like &ldquo;receipt&rdquo;, &ldquo;legal&rdquo;,
                &ldquo;sunset&rdquo;, or &ldquo;dark&rdquo;.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {results.map((res) => (
                <button
                  key={res.file.id}
                  type="button"
                  onClick={() => setInspectFileId(res.file.id)}
                  className={`flex w-full items-center justify-between gap-4 px-5 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer ${
                    inspectedFile?.id === res.file.id ? 'bg-blue-50/50 dark:bg-blue-950/20' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {res.file.previewUrl ? (
                      <img
                        src={res.file.previewUrl}
                        alt={res.file.name}
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 rounded border border-slate-200 object-cover dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded border border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 shrink-0">
                        <Sparkles className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                        {res.file.name}
                      </div>
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {res.matchedSignals.length > 0
                          ? res.matchedSignals.join(' · ')
                          : res.file.path}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      {(res.score * 100).toFixed(0)}%
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {formatBytes(res.file.size)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Local OCR & Visual Embedding Inspector */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Local OCR &amp; Feature Inspector
            </h3>
          </div>
          {inspectedFile ? (
            <div className="mt-4 space-y-4">
              <div>
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  {inspectedFile.name}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {inspectedFile.path}
                </div>
              </div>

              {inspectedFile.previewUrl && (
                <div className="flex h-44 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                  <img
                    src={inspectedFile.previewUrl}
                    alt={inspectedFile.name}
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              )}

              <div>
                <div className="mb-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                  Extracted Optical / Document Text
                </div>
                <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                  {inspectedFile.ocrText || 'No text extracted yet.'}
                </pre>
              </div>

              {inspectedFile.semanticLabels && inspectedFile.semanticLabels.length > 0 && (
                <div>
                  <div className="mb-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                    On-Device Concept Signals
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {inspectedFile.semanticLabels.join(' · ')}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Select a file on the left to inspect its local OCR and visual profile.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
