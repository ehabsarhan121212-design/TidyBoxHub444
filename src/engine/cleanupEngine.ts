import { VirtualFile } from '../types/tidybox';

export interface DirectoryNode {
  name: string;
  path: string;
  isEmpty: boolean;
  fileCount: number;
  recursiveFileCount: number;
  children: DirectoryNode[];
  files: VirtualFile[];
}

/**
 * Normalizes and collects all directories present in the workspace,
 * including explicitly tracked empty directories.
 */
export function buildDirectoryTree(
  files: VirtualFile[],
  trackedEmptyDirs: string[]
): {
  root: DirectoryNode;
  emptyDirectories: string[];
  maxDepth: number;
} {
  const dirFiles = new Map<string, VirtualFile[]>();
  const allDirPaths = new Set<string>();

  const registerAncestors = (dirPath: string) => {
    if (!dirPath) return;
    const parts = dirPath.split('/').filter(Boolean);
    let current = '';
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      allDirPaths.add(current);
    }
  };

  for (const f of files) {
    const dir = f.directory.replace(/^\/+|\/+$/g, '');
    registerAncestors(dir);
    const list = dirFiles.get(dir) || [];
    list.push(f);
    dirFiles.set(dir, list);
  }

  for (const emptyPath of trackedEmptyDirs) {
    registerAncestors(emptyPath.replace(/^\/+|\/+$/g, ''));
  }

  let maxDepth = 0;
  for (const d of allDirPaths) {
    const depth = d.split('/').length;
    if (depth > maxDepth) maxDepth = depth;
  }

  const buildNode = (path: string, name: string): DirectoryNode => {
    const directFiles = dirFiles.get(path) || [];
    const prefix = path ? `${path}/` : '';
    const childNames = new Set<string>();

    for (const candidate of allDirPaths) {
      if (candidate.startsWith(prefix)) {
        const rest = candidate.slice(prefix.length);
        if (rest && !rest.includes('/')) {
          childNames.add(rest);
        }
      }
    }

    const children = Array.from(childNames)
      .sort((a, b) => a.localeCompare(b))
      .map((childName) => buildNode(prefix + childName, childName));

    const recursiveFileCount =
      directFiles.length + children.reduce((acc, c) => acc + c.recursiveFileCount, 0);

    return {
      name,
      path,
      isEmpty: path !== '' && recursiveFileCount === 0,
      fileCount: directFiles.length,
      recursiveFileCount,
      children,
      files: directFiles,
    };
  };

  const root = buildNode('', 'Workspace Root');

  const emptyDirectories: string[] = [];
  const collectEmpty = (node: DirectoryNode) => {
    if (node.isEmpty && node.path) {
      emptyDirectories.push(node.path);
    }
    node.children.forEach(collectEmpty);
  };
  collectEmpty(root);

  return { root, emptyDirectories, maxDepth };
}

export interface FlattenPlanItem {
  file: VirtualFile;
  oldPath: string;
  newPath: string;
  collisionRenamed: boolean;
}

/**
 * Plans nested folder flattening, moving all files to root level while resolving name collisions.
 */
export function planDirectoryFlatten(files: VirtualFile[]): FlattenPlanItem[] {
  const usedNames = new Set<string>();
  return files.map((file) => {
    let candidateName = file.name;
    let collisionRenamed = false;

    if (usedNames.has(candidateName.toLowerCase())) {
      collisionRenamed = true;
      const dotIdx = file.name.lastIndexOf('.');
      const stem = dotIdx > 0 ? file.name.slice(0, dotIdx) : file.name;
      const ext = dotIdx > 0 ? file.name.slice(dotIdx) : '';
      let counter = 1;
      while (usedNames.has(`${stem}_${counter}${ext}`.toLowerCase())) {
        counter++;
      }
      candidateName = `${stem}_${counter}${ext}`;
    }

    usedNames.add(candidateName.toLowerCase());
    return {
      file,
      oldPath: file.path,
      newPath: candidateName,
      collisionRenamed,
    };
  });
}

export function executeDirectoryFlatten(
  files: VirtualFile[],
  plan: FlattenPlanItem[]
): VirtualFile[] {
  const map = new Map(plan.map((p) => [p.file.id, p]));
  return files.map((file) => {
    const item = map.get(file.id);
    if (!item) return file;
    return {
      ...file,
      name: item.newPath,
      path: item.newPath,
      directory: '',
    };
  });
}
