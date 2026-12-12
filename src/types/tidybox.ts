export type ModuleId =
  | 'workspace'
  | 'drive'
  | 'dedup'
  | 'sort'
  | 'pdf'
  | 'cleanup'
  | 'ai'
  | 'vault'
  | 'journal';

export interface VirtualFile {
  id: string;
  name: string;
  /** Relative POSIX-style path inside the local workspace, e.g. "Downloads/2026/receipt.png" */
  path: string;
  /** Parent directory path, e.g. "Downloads/2026" or "" for root */
  directory: string;
  size: number;
  mimeType: string;
  extension: string;
  lastModified: number;
  data: Uint8Array;
  previewUrl?: string;
  width?: number;
  height?: number;
  /** 8KB preliminary chunk SHA-256 hex digest */
  preHash8k?: string;
  /** Full SHA-256 hex digest */
  sha256?: string;
  /** 64-bit perceptual difference hash (16 hex chars) */
  dHash?: string;
  /** Extracted local text or OCR output */
  ocrText?: string;
  /** On-device semantic feature vector */
  semanticVector?: number[];
  /** Human-readable visual/semantic signals */
  semanticLabels?: string[];
  /** Last evaluated sort destination */
  sortCategory?: string;
  matchedRuleId?: string;
}

export interface DuplicateGroup {
  id: string;
  matchType: 'exact-sha256' | 'perceptual-dhash';
  similarity: number;
  files: VirtualFile[];
  recommendedKeepId: string;
  reason: string;
}

export interface SortRule {
  id: string;
  name: string;
  priority: number;
  targetCategory: string;
  keywords: string[];
  extensions: string[];
  pathSegments: string[];
  enabled: boolean;
}

export type UnmatchedPolicy = 'General_Files' | 'Keep_In_Root' | 'Quarantine_Unsorted';

export interface SortConfig {
  unmatchedPolicy: UnmatchedPolicy;
  rules: SortRule[];
}

export interface SortPlanItem {
  file: VirtualFile;
  targetCategory: string;
  destinationPath: string;
  matchedRuleName: string;
  reason: string;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  module: 'SYSTEM' | 'DRIVE' | 'DEDUP' | 'SORT' | 'PDF' | 'CLEANUP' | 'VAULT' | 'AI' | 'UNDO';
  level: 'info' | 'success' | 'warn' | 'error' | 'dry-run';
  message: string;
}

export interface UndoEntry {
  id: string;
  timestamp: number;
  module: 'DEDUP' | 'SORT' | 'PDF' | 'CLEANUP' | 'VAULT';
  description: string;
  affectedCount: number;
  previousFiles: VirtualFile[];
  previousEmptyDirs: string[];
}

export interface VaultItem {
  id: string;
  originalName: string;
  originalPath: string;
  originalSize: number;
  mimeType: string;
  encryptedAt: number;
  ivHex: string;
  saltHex: string;
  ciphertext: ArrayBuffer;
  sha256Original: string;
}

export interface SemanticSearchResult {
  file: VirtualFile;
  score: number;
  matchedSignals: string[];
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  parents?: string[];
  md5Checksum?: string;
  webViewLink?: string;
}
