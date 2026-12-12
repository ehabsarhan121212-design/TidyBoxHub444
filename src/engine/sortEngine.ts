import { SortConfig, SortPlanItem, SortRule, VirtualFile } from '../types/tidybox';

export const DEFAULT_SORT_CONFIG: SortConfig = {
  unmatchedPolicy: 'General_Files',
  rules: [
    {
      id: 'rule-legal-ids',
      name: 'Legal Documents & Identity Scans',
      priority: 1,
      targetCategory: 'Legal_and_IDs',
      keywords: ['nda', 'contract', 'agreement', 'passport', 'license', 'legal', 'id_card', 'tax', 'w2'],
      extensions: ['pdf', 'docx', 'doc'],
      pathSegments: ['legal', 'ids', 'contracts', 'tax'],
      enabled: true,
    },
    {
      id: 'rule-media-scans',
      name: 'Receipts, Photos & Visual Scans',
      priority: 2,
      targetCategory: 'Media_and_Scans',
      keywords: ['receipt', 'invoice', 'scan', 'photo', 'sunset', 'img', 'screenshot', 'architecture'],
      extensions: ['png', 'jpg', 'jpeg', 'webp', 'heic', 'bmp'],
      pathSegments: ['scans', 'receipts', 'photos', 'camera', 'media'],
      enabled: true,
    },
    {
      id: 'rule-general-notes',
      name: 'Text Notes & Structured Data',
      priority: 3,
      targetCategory: 'General_Files',
      keywords: ['note', 'todo', 'readme', 'config', 'manifest', 'export'],
      extensions: ['txt', 'md', 'json', 'csv', 'xml'],
      pathSegments: ['notes', 'docs', 'desktop'],
      enabled: true,
    },
  ],
};

function matchesRule(file: VirtualFile, rule: SortRule): { matched: boolean; reason: string } {
  const ext = file.extension.toLowerCase();
  const nameLower = file.name.toLowerCase();
  const pathLower = file.path.toLowerCase();
  const ocrLower = (file.ocrText || '').toLowerCase();

  const reasons: string[] = [];

  // Keyword match (filename or extracted OCR/text)
  for (const kw of rule.keywords) {
    const k = kw.trim().toLowerCase();
    if (!k) continue;
    if (nameLower.includes(k)) {
      reasons.push(`keyword "${kw}" in filename`);
      break;
    }
    if (ocrLower && ocrLower.includes(k)) {
      reasons.push(`keyword "${kw}" in extracted text`);
      break;
    }
  }

  // Path segment match
  for (const seg of rule.pathSegments) {
    const s = seg.trim().toLowerCase();
    if (!s) continue;
    const segments = pathLower.split('/').filter(Boolean);
    if (segments.some((part) => part.includes(s))) {
      reasons.push(`path segment "${seg}"`);
      break;
    }
  }

  // Extension match
  const normalizedExts = rule.extensions.map((e) => e.trim().toLowerCase().replace(/^\./, ''));
  const extMatched = normalizedExts.includes(ext);

  // A rule matches if:
  // - keyword or path segment hits (and if extensions are specified, either extension matches OR keyword hit directly on file content/name)
  // - OR extension matches when keywords/pathSegments are empty
  if (reasons.length > 0) {
    if (normalizedExts.length === 0 || extMatched) {
      return { matched: true, reason: `${reasons.join(' + ')}${extMatched ? ` + .${ext}` : ''}` };
    }
    // Strong keyword hit in filename or OCR still routes even if extension differs
    return { matched: true, reason: reasons.join(' + ') };
  }

  if (extMatched && rule.keywords.length === 0 && rule.pathSegments.length === 0) {
    return { matched: true, reason: `extension .${ext}` };
  }

  // Fallback: if extension matches and category is Media_and_Scans or General_Files
  if (extMatched && rule.targetCategory !== 'Legal_and_IDs') {
    return { matched: true, reason: `extension .${ext}` };
  }

  return { matched: false, reason: '' };
}

/**
 * Evaluates all files against the JSON rule engine sorted by ascending priority.
 */
export function evaluateSortPlan(files: VirtualFile[], config: SortConfig): SortPlanItem[] {
  const activeRules = [...config.rules]
    .filter((r) => r.enabled)
    .sort((a, b) => a.priority - b.priority);

  const usedPaths = new Set<string>();

  return files.map((file) => {
    let matchedCategory = '';
    let matchedRuleName = '';
    let reason = '';

    for (const rule of activeRules) {
      const check = matchesRule(file, rule);
      if (check.matched) {
        matchedCategory = rule.targetCategory;
        matchedRuleName = rule.name;
        reason = `Priority ${rule.priority}: ${check.reason}`;
        break;
      }
    }

    if (!matchedCategory) {
      matchedRuleName = `Unmatched Policy (${config.unmatchedPolicy})`;
      if (config.unmatchedPolicy === 'Keep_In_Root') {
        matchedCategory = '';
        reason = 'No rule matched · kept in root';
      } else {
        matchedCategory = config.unmatchedPolicy;
        reason = `No rule matched · routed via ${config.unmatchedPolicy}`;
      }
    }

    const baseDir = matchedCategory ? `${matchedCategory}/` : '';
    let candidatePath = `${baseDir}${file.name}`;
    if (usedPaths.has(candidatePath)) {
      const dotIdx = file.name.lastIndexOf('.');
      const stem = dotIdx > 0 ? file.name.slice(0, dotIdx) : file.name;
      const ext = dotIdx > 0 ? file.name.slice(dotIdx) : '';
      let counter = 1;
      while (usedPaths.has(`${baseDir}${stem}_${counter}${ext}`)) {
        counter++;
      }
      candidatePath = `${baseDir}${stem}_${counter}${ext}`;
    }
    usedPaths.add(candidatePath);

    return {
      file,
      targetCategory: matchedCategory || 'Root',
      destinationPath: candidatePath,
      matchedRuleName,
      reason,
    };
  });
}

export function applySortPlan(files: VirtualFile[], plan: SortPlanItem[]): VirtualFile[] {
  const planMap = new Map(plan.map((p) => [p.file.id, p]));
  return files.map((file) => {
    const item = planMap.get(file.id);
    if (!item) return file;
    const parts = item.destinationPath.split('/');
    const newName = parts.pop() || file.name;
    const newDir = parts.join('/');
    return {
      ...file,
      name: newName,
      path: item.destinationPath,
      directory: newDir,
      sortCategory: item.targetCategory,
      matchedRuleId: item.matchedRuleName,
    };
  });
}
