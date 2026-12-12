import React, { useMemo, useState } from 'react';
import { ArrowRight, CloudUpload, Code2, FolderTree, Play, Plus, RotateCcw } from 'lucide-react';
import { DEFAULT_SORT_CONFIG, evaluateSortPlan } from '../engine/sortEngine';
import { SortConfig, SortRule, UnmatchedPolicy, VirtualFile } from '../types/tidybox';

interface SortViewProps {
  files: VirtualFile[];
  config: SortConfig;
  dryRun: boolean;
  isSignedIn?: boolean;
  isSavingCloud?: boolean;
  onChangeConfig: (next: SortConfig) => void;
  onExecuteSort: () => void;
  onSaveCloudRules?: () => void;
}

export const SortView: React.FC<SortViewProps> = ({
  files,
  config,
  dryRun,
  isSignedIn = false,
  isSavingCloud = false,
  onChangeConfig,
  onExecuteSort,
  onSaveCloudRules,
}) => {
  const [mode, setMode] = useState<'builder' | 'json'>('builder');
  const [jsonDraft, setJsonDraft] = useState(() => JSON.stringify(config, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);

  const plan = useMemo(() => evaluateSortPlan(files, config), [files, config]);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of plan) {
      map[item.targetCategory] = (map[item.targetCategory] || 0) + 1;
    }
    return map;
  }, [plan]);

  const handleRuleUpdate = (id: string, patch: Partial<SortRule>) => {
    const next: SortConfig = {
      ...config,
      rules: config.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    };
    onChangeConfig(next);
    setJsonDraft(JSON.stringify(next, null, 2));
  };

  const handleAddRule = () => {
    const nextRule: SortRule = {
      id: `rule-${Date.now()}`,
      name: 'Custom Category Rule',
      priority: config.rules.length + 1,
      targetCategory: 'Custom_Archive',
      keywords: ['archive'],
      extensions: ['zip', 'tar'],
      pathSegments: [],
      enabled: true,
    };
    const next: SortConfig = {
      ...config,
      rules: [...config.rules, nextRule],
    };
    onChangeConfig(next);
    setJsonDraft(JSON.stringify(next, null, 2));
  };

  const handleApplyJson = () => {
    try {
      const parsed = JSON.parse(jsonDraft) as SortConfig;
      if (!Array.isArray(parsed.rules) || !parsed.unmatchedPolicy) {
        setJsonError('JSON must contain "unmatchedPolicy" and a "rules" array.');
        return;
      }
      setJsonError(null);
      onChangeConfig(parsed);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON syntax.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Smart Sorting &amp; JSON Rule Engine
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Route files automatically into Legal_and_IDs, Media_and_Scans, General_Files, or custom
              directories using priority-ordered keyword, extension, and path segment rules.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('builder');
                  setJsonError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'builder'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <FolderTree className="h-3.5 w-3.5" />
                Rule Builder
              </button>
              <button
                type="button"
                onClick={() => {
                  setJsonDraft(JSON.stringify(config, null, 2));
                  setMode('json');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'json'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                JSON Config
              </button>
            </div>

            {isSignedIn && onSaveCloudRules && (
              <button
                type="button"
                onClick={onSaveCloudRules}
                disabled={isSavingCloud}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                {isSavingCloud ? 'Saving...' : 'Sync Rules to Firestore'}
              </button>
            )}

            <button
              type="button"
              onClick={onExecuteSort}
              disabled={files.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {dryRun ? 'Simulate Smart Sort' : 'Execute Smart Sort'}
            </button>
          </div>
        </div>

        {/* Unmatched Policy & Category Summary */}
        <div className="mt-5 flex flex-col gap-4 border-t border-slate-200 pt-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <label
              htmlFor="unmatched-policy"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Unmatched Policy:
            </label>
            <select
              id="unmatched-policy"
              value={config.unmatchedPolicy}
              onChange={(e) => {
                const next = {
                  ...config,
                  unmatchedPolicy: e.target.value as UnmatchedPolicy,
                };
                onChangeConfig(next);
                setJsonDraft(JSON.stringify(next, null, 2));
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="General_Files">Route to General_Files</option>
              <option value="Keep_In_Root">Keep in Root</option>
              <option value="Quarantine_Unsorted">Move to Quarantine_Unsorted</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            {Object.entries(categoryCounts).map(([cat, count], idx) => (
              <React.Fragment key={cat}>
                {idx > 0 && <span aria-hidden="true">·</span>}
                <span>
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                    {cat}
                  </strong>{' '}
                  ({count})
                </span>
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>

      {/* Rule Editor */}
      {mode === 'json' ? (
        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between pb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Custom JSON Rule Engine Definition
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onChangeConfig(DEFAULT_SORT_CONFIG);
                  setJsonDraft(JSON.stringify(DEFAULT_SORT_CONFIG, null, 2));
                  setJsonError(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Defaults
              </button>
              <button
                type="button"
                onClick={handleApplyJson}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 cursor-pointer"
              >
                Apply JSON Rules
              </button>
            </div>
          </div>
          <textarea
            value={jsonDraft}
            onChange={(e) => setJsonDraft(e.target.value)}
            rows={14}
            spellCheck={false}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
          />
          {jsonError && (
            <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">{jsonError}</p>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Active Priority Rules
            </h3>
            <button
              type="button"
              onClick={handleAddRule}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Rule
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {config.rules.map((rule) => (
              <div key={rule.id} className="grid gap-3 p-4 lg:grid-cols-12 lg:items-center">
                <div className="flex items-center gap-2.5 lg:col-span-3">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(e) => handleRuleUpdate(rule.id, { enabled: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <input
                    type="text"
                    value={rule.targetCategory}
                    onChange={(e) =>
                      handleRuleUpdate(rule.id, { targetCategory: e.target.value })
                    }
                    className="w-full rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="text-[11px] text-slate-500 dark:text-slate-400">Priority</label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={rule.priority}
                    onChange={(e) =>
                      handleRuleUpdate(rule.id, { priority: Number(e.target.value) || 1 })
                    }
                    className="mt-0.5 w-full rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div className="lg:col-span-3">
                  <label className="text-[11px] text-slate-500 dark:text-slate-400">
                    Keywords (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={rule.keywords.join(', ')}
                    onChange={(e) =>
                      handleRuleUpdate(rule.id, {
                        keywords: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className="mt-0.5 w-full rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="text-[11px] text-slate-500 dark:text-slate-400">
                    Extensions
                  </label>
                  <input
                    type="text"
                    value={rule.extensions.join(', ')}
                    onChange={(e) =>
                      handleRuleUpdate(rule.id, {
                        extensions: e.target.value
                          .split(',')
                          .map((s) => s.trim().replace(/^\./, ''))
                          .filter(Boolean),
                      })
                    }
                    className="mt-0.5 w-full rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="text-[11px] text-slate-500 dark:text-slate-400">
                    Path Segments
                  </label>
                  <input
                    type="text"
                    value={rule.pathSegments.join(', ')}
                    onChange={(e) =>
                      handleRuleUpdate(rule.id, {
                        pathSegments: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className="mt-0.5 w-full rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Routing Plan Preview Table */}
      <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Live Routing Preview ({plan.length} files)
          </h3>
        </div>
        {plan.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Load files into the workspace to preview Smart Sorting routes.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <th className="px-4 py-2.5 font-medium">Current Path</th>
                  <th className="px-4 py-2.5 font-medium">Planned Destination</th>
                  <th className="px-4 py-2.5 font-medium">Matched Rule &amp; Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {plan.map((item) => (
                  <tr key={item.file.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {item.file.path}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] font-medium text-blue-700 dark:text-blue-400">
                      <span className="inline-flex items-center gap-1.5">
                        <ArrowRight className="h-3 w-3 shrink-0" />
                        {item.destinationPath}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {item.matchedRuleName}
                      </span>{' '}
                      · <span className="text-slate-500 dark:text-slate-400">{item.reason}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
