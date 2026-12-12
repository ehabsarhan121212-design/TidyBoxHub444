import React, { useMemo, useState } from 'react';
import { Check, CopyCheck, Eye, ScanSearch, Trash2 } from 'lucide-react';
import { formatBytes } from '../engine/localIo';
import { DuplicateGroup, VirtualFile } from '../types/tidybox';

interface DedupViewProps {
  files: VirtualFile[];
  groups: DuplicateGroup[];
  dHashThreshold: number;
  includePerceptual: boolean;
  dryRun: boolean;
  isScanning: boolean;
  onThresholdChange: (val: number) => void;
  onTogglePerceptual: (val: boolean) => void;
  onRunScan: () => void;
  onPurgeDuplicates: (removeIds: string[], summary: string) => void;
}

export const DedupView: React.FC<DedupViewProps> = ({
  files,
  groups,
  dHashThreshold,
  includePerceptual,
  dryRun,
  isScanning,
  onThresholdChange,
  onTogglePerceptual,
  onRunScan,
  onPurgeDuplicates,
}) => {
  const [selectedKeepMap, setSelectedKeepMap] = useState<Record<string, string>>({});
  const [compareGroup, setCompareGroup] = useState<DuplicateGroup | null>(null);

  const getKeepId = (group: DuplicateGroup) =>
    selectedKeepMap[group.id] || group.recommendedKeepId;

  const { totalDuplicateFiles, reclaimableBytes, allRemoveIds } = useMemo(() => {
    const ids: string[] = [];
    let bytes = 0;
    for (const g of groups) {
      const keepId = selectedKeepMap[g.id] || g.recommendedKeepId;
      for (const f of g.files) {
        if (f.id !== keepId && !ids.includes(f.id)) {
          ids.push(f.id);
          bytes += f.size;
        }
      }
    }
    return {
      totalDuplicateFiles: ids.length,
      reclaimableBytes: bytes,
      allRemoveIds: ids,
    };
  }, [groups, selectedKeepMap]);

  return (
    <div className="space-y-6">
      {/* Configuration & Scan Controls */}
      <div className="rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Deduplication Engine
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Two-stage exact byte screening (8KB chunk pre-hash + full SHA-256) paired with 64-bit
              perceptual dHash image clustering and automated Best Original retention.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onRunScan}
              disabled={files.length === 0 || isScanning}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ScanSearch className="h-3.5 w-3.5" />
              {isScanning ? 'Scanning Hashes...' : 'Run Deduplication Scan'}
            </button>
            {allRemoveIds.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onPurgeDuplicates(
                    allRemoveIds,
                    `Purged ${allRemoveIds.length} duplicate files (${formatBytes(reclaimableBytes)})`
                  )
                }
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {dryRun
                  ? `Simulate Purge (${allRemoveIds.length})`
                  : `Purge ${allRemoveIds.length} Duplicates`}
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 grid gap-4 border-t border-slate-200 pt-5 dark:border-slate-800 md:grid-cols-2">
          <label className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                64-bit dHash Perceptual Image Matching
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Detect visually identical images even after resizing or JPEG recompression
              </div>
            </div>
            <input
              type="checkbox"
              checked={includePerceptual}
              onChange={(e) => onTogglePerceptual(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
          </label>

          <div className="flex flex-col justify-center rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-900 dark:text-slate-100">
                dHash Similarity Threshold
              </span>
              <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                {dHashThreshold}%
              </span>
            </div>
            <input
              type="range"
              min={85}
              max={99}
              step={1}
              value={dHashThreshold}
              disabled={!includePerceptual}
              onChange={(e) => onThresholdChange(Number(e.target.value))}
              className="mt-2 w-full accent-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Duplicate Clusters</div>
          <div className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {groups.length}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Redundant Copies</div>
          <div className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {totalDuplicateFiles}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Reclaimable Storage</div>
          <div className="mt-1 text-xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {formatBytes(reclaimableBytes)}
          </div>
        </div>
      </div>

      {/* Cluster Results */}
      {groups.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <CopyCheck className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
            No duplicate clusters currently flagged
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Click &ldquo;Run Deduplication Scan&rdquo; to evaluate exact SHA-256 byte matches and
            64-bit dHash perceptual similarity across all workspace files.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => {
            const keepId = getKeepId(group);
            const hasImages = group.files.some((f) => Boolean(f.previewUrl));
            return (
              <div
                key={group.id}
                className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-col gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {group.matchType === 'exact-sha256'
                        ? 'Exact Byte Match (SHA-256)'
                        : 'Perceptual Visual Match (64-bit dHash)'}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {group.files.length} files · {group.similarity.toFixed(1)}% similarity ·{' '}
                      {group.reason}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {hasImages && (
                      <button
                        type="button"
                        onClick={() => setCompareGroup(group)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Visual Diff
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const removeForGroup = group.files
                          .filter((f) => f.id !== keepId)
                          .map((f) => f.id);
                        onPurgeDuplicates(
                          removeForGroup,
                          `Purged ${removeForGroup.length} duplicate(s) from cluster ${group.id}`
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400 dark:hover:bg-red-950/70 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {dryRun ? 'Simulate Group Purge' : 'Purge Non-Originals'}
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {group.files.map((file) => {
                    const isKept = file.id === keepId;
                    const isRecommended = file.id === group.recommendedKeepId;
                    return (
                      <div
                        key={file.id}
                        className="flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {file.previewUrl && (
                            <img
                              src={file.previewUrl}
                              alt={file.name}
                              referrerPolicy="no-referrer"
                              className="h-10 w-10 rounded border border-slate-200 object-cover dark:border-slate-700 shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                                {file.name}
                              </span>
                              {isRecommended && (
                                <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                  · Best Original
                                </span>
                              )}
                            </div>
                            <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {file.path} · {formatBytes(file.size)}
                              {file.width && file.height ? ` · ${file.width}×${file.height}px` : ''}
                              {file.dHash ? ` · dHash ${file.dHash}` : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedKeepMap((prev) => ({ ...prev, [group.id]: file.id }))
                            }
                            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              isKept
                                ? 'bg-emerald-600 text-white'
                                : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                            }`}
                          >
                            {isKept ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                Retain Original
                              </>
                            ) : (
                              'Mark Keep'
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Visual Side-by-Side Comparison Panel */}
      {compareGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Side-by-Side Image Comparison ({compareGroup.similarity.toFixed(1)}% Similarity)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{compareGroup.reason}</p>
              </div>
              <button
                type="button"
                onClick={() => setCompareGroup(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                Close Preview
              </button>
            </div>
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              {compareGroup.files.map((file) => {
                const isKept = file.id === getKeepId(compareGroup);
                return (
                  <div
                    key={file.id}
                    className={`rounded-lg border p-4 ${
                      isKept
                        ? 'border-emerald-500 bg-emerald-50/30 dark:border-emerald-700 dark:bg-emerald-950/20'
                        : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="truncate text-slate-900 dark:text-slate-100">{file.name}</span>
                      <span
                        className={
                          isKept
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }
                      >
                        {isKept ? 'Keep Original' : 'Duplicate Candidate'}
                      </span>
                    </div>
                    {file.previewUrl && (
                      <div className="mt-3 flex h-56 items-center justify-center overflow-hidden rounded border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                        <img
                          src={file.previewUrl}
                          alt={file.name}
                          referrerPolicy="no-referrer"
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                    )}
                    <div className="mt-3 space-y-1 font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                      <div>Path: {file.path}</div>
                      <div>
                        Dimensions: {file.width}×{file.height}px · Size: {formatBytes(file.size)}
                      </div>
                      <div>64-bit dHash: {file.dHash || 'N/A'}</div>
                      <div>8KB Pre-Hash: {(file.preHash8k || '').slice(0, 16)}…</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
