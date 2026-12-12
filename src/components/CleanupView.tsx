import React, { useMemo } from 'react';
import { Folder, FolderMinus, FolderOpen, Layers, Trash2 } from 'lucide-react';
import {
  buildDirectoryTree,
  DirectoryNode,
  planDirectoryFlatten,
} from '../engine/cleanupEngine';
import { VirtualFile } from '../types/tidybox';

interface CleanupViewProps {
  files: VirtualFile[];
  emptyDirs: string[];
  dryRun: boolean;
  onFlattenWorkspace: () => void;
  onPruneEmptyDirs: () => void;
}

const TreeNodeRow: React.FC<{ node: DirectoryNode; depth: number }> = ({ node, depth }) => {
  return (
    <div>
      {node.path !== '' && (
        <div
          className="flex items-center justify-between py-1.5 pr-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
          style={{ paddingLeft: `${depth * 18}px` }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {node.isEmpty ? (
              <Folder className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            ) : (
              <FolderOpen className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            )}
            <span
              className={`truncate font-mono ${
                node.isEmpty
                  ? 'text-amber-700 dark:text-amber-400 font-medium'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {node.name}/
            </span>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
            {node.isEmpty
              ? 'Empty directory'
              : `${node.recursiveFileCount} file${node.recursiveFileCount === 1 ? '' : 's'}`}
          </span>
        </div>
      )}
      {node.files.map((f) => (
        <div
          key={f.id}
          className="flex items-center justify-between py-1 pr-3 font-mono text-[11px] text-slate-500 dark:text-slate-400"
          style={{ paddingLeft: `${(depth + 1) * 18}px` }}
        >
          <span className="truncate">{f.name}</span>
        </div>
      ))}
      {node.children.map((child) => (
        <TreeNodeRow key={child.path} node={child} depth={depth + 1} />
      ))}
    </div>
  );
};

export const CleanupView: React.FC<CleanupViewProps> = ({
  files,
  emptyDirs,
  dryRun,
  onFlattenWorkspace,
  onPruneEmptyDirs,
}) => {
  const treeInfo = useMemo(
    () => buildDirectoryTree(files, emptyDirs),
    [files, emptyDirs]
  );

  const flattenPlan = useMemo(() => planDirectoryFlatten(files), [files]);
  const nestedCount = useMemo(
    () => flattenPlan.filter((item) => item.oldPath !== item.newPath).length,
    [flattenPlan]
  );
  const collisionCount = useMemo(
    () => flattenPlan.filter((item) => item.collisionRenamed).length,
    [flattenPlan]
  );

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Directory Cleanup &amp; Flattening
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Bring deeply nested files up to root level with automatic collision resolution, and
              recursively delete empty directories.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onFlattenWorkspace}
              disabled={nestedCount === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" />
              {dryRun
                ? `Simulate Flatten (${nestedCount} nested)`
                : `Flatten Folders (${nestedCount})`}
            </button>
            <button
              type="button"
              onClick={onPruneEmptyDirs}
              disabled={treeInfo.emptyDirectories.length === 0}
              className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400 dark:hover:bg-red-950/70 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {dryRun
                ? `Simulate Prune (${treeInfo.emptyDirectories.length} empty)`
                : `Prune Empty Dirs (${treeInfo.emptyDirectories.length})`}
            </button>
          </div>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Max Nesting Depth</div>
          <div className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {treeInfo.maxDepth} level{treeInfo.maxDepth === 1 ? '' : 's'}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Nested Files to Lift</div>
          <div className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {nestedCount}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              ({collisionCount} collision rename{collisionCount === 1 ? '' : 's'})
            </span>
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Empty Directories</div>
          <div className="mt-1 text-xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
            {treeInfo.emptyDirectories.length}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Directory Hierarchy */}
        <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Current Directory Hierarchy
            </h3>
          </div>
          <div className="max-h-96 overflow-y-auto py-2">
            {files.length === 0 && treeInfo.emptyDirectories.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No directories in workspace.
              </div>
            ) : (
              <TreeNodeRow node={treeInfo.root} depth={0} />
            )}
          </div>
        </div>

        {/* Empty Directories & Flatten Preview */}
        <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Empty Folders &amp; Flatten Delta
            </h3>
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
            {treeInfo.emptyDirectories.length > 0 && (
              <div className="p-4 space-y-2">
                <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                  Detected Empty Directories ({treeInfo.emptyDirectories.length})
                </div>
                {treeInfo.emptyDirectories.map((dir) => (
                  <div
                    key={dir}
                    className="flex items-center gap-2 font-mono text-xs text-slate-700 dark:text-slate-300"
                  >
                    <FolderMinus className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>{dir}/</span>
                  </div>
                ))}
              </div>
            )}

            {nestedCount > 0 ? (
              <div className="p-4 space-y-2">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Flatten Path Changes ({nestedCount})
                </div>
                {flattenPlan
                  .filter((p) => p.oldPath !== p.newPath)
                  .map((item) => (
                    <div
                      key={item.file.id}
                      className="flex items-center justify-between gap-2 font-mono text-[11px]"
                    >
                      <span className="truncate text-slate-500 dark:text-slate-400">
                        {item.oldPath}
                      </span>
                      <span className="shrink-0 font-medium text-blue-600 dark:text-blue-400">
                        → {item.newPath}
                      </span>
                    </div>
                  ))}
              </div>
            ) : (
              <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                All files are already at root level.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
