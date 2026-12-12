import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { SortRule, UnmatchedPolicy } from '../types/tidybox';
import { db, handleFirestoreError, OperationType } from './firebaseClient';

export interface CloudWorkspaceSettings {
  dHashThreshold: number;
  includePerceptual: boolean;
  unmatchedPolicy: UnmatchedPolicy;
}

export interface CloudAuditEntry {
  id: string;
  module: 'DEDUP' | 'SORT' | 'PDF' | 'CLEANUP' | 'VAULT' | 'DRIVE';
  description: string;
  affectedCount: number;
  createdAtMs: number;
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

function sanitizeStringList(list: string[]): string[] {
  return list
    .map((s) => s.trim().slice(0, 64))
    .filter((s) => s.length >= 1)
    .slice(0, 25);
}

function clampThreshold(val: number): number {
  return Math.min(99, Math.max(85, Math.round(val)));
}

/**
 * Ensures the user's root settings document exists and returns stored preferences.
 */
export async function ensureAndLoadUserSettings(
  uid: string,
  defaults: CloudWorkspaceSettings
): Promise<CloudWorkspaceSettings> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  const ref = doc(db, 'users', safeUid);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload = {
        ownerId: safeUid,
        dHashThreshold: clampThreshold(defaults.dHashThreshold),
        includePerceptual: Boolean(defaults.includePerceptual),
        unmatchedPolicy: defaults.unmatchedPolicy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return defaults;
    }

    const data = snap.data();
    return {
      dHashThreshold:
        typeof data.dHashThreshold === 'number'
          ? clampThreshold(data.dHashThreshold)
          : defaults.dHashThreshold,
      includePerceptual:
        typeof data.includePerceptual === 'boolean'
          ? data.includePerceptual
          : defaults.includePerceptual,
      unmatchedPolicy:
        data.unmatchedPolicy === 'General_Files' ||
        data.unmatchedPolicy === 'Keep_In_Root' ||
        data.unmatchedPolicy === 'Quarantine_Unsorted'
          ? data.unmatchedPolicy
          : defaults.unmatchedPolicy,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserSettings(
  uid: string,
  settings: CloudWorkspaceSettings
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  const ref = doc(db, 'users', safeUid);

  try {
    await updateDoc(ref, {
      dHashThreshold: clampThreshold(settings.dHashThreshold),
      includePerceptual: Boolean(settings.includePerceptual),
      unmatchedPolicy: settings.unmatchedPolicy,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadCloudSortRules(uid: string): Promise<SortRule[]> {
  const safeUid = sanitizeId(uid);
  const colPath = `users/${safeUid}/sortRules`;

  try {
    const q = query(
      collection(db, 'users', safeUid, 'sortRules'),
      where('ownerId', '==', safeUid),
      limit(50)
    );
    const snap = await getDocs(q);
    const rules: SortRule[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      rules.push({
        id: docSnap.id,
        name: String(d.name || 'Rule'),
        priority: typeof d.priority === 'number' ? d.priority : 1,
        targetCategory: String(d.targetCategory || 'General_Files'),
        keywords: Array.isArray(d.keywords) ? d.keywords.map(String) : [],
        extensions: Array.isArray(d.extensions) ? d.extensions.map(String) : [],
        pathSegments: Array.isArray(d.pathSegments) ? d.pathSegments.map(String) : [],
        enabled: Boolean(d.enabled),
      });
    });
    rules.sort((a, b) => a.priority - b.priority);
    return rules;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function syncCloudSortRules(uid: string, rules: SortRule[]): Promise<void> {
  const safeUid = sanitizeId(uid);
  const colPath = `users/${safeUid}/sortRules`;

  // Ensure parent user document exists first (Master Gate invariant)
  await ensureAndLoadUserSettings(safeUid, {
    dHashThreshold: 90,
    includePerceptual: true,
    unmatchedPolicy: 'General_Files',
  });

  try {
    const existingSnap = await getDocs(
      query(
        collection(db, 'users', safeUid, 'sortRules'),
        where('ownerId', '==', safeUid),
        limit(50)
      )
    );
    const desiredIds = new Set(rules.map((r) => sanitizeId(r.id)));
    for (const oldDoc of existingSnap.docs) {
      if (!desiredIds.has(oldDoc.id)) {
        await deleteDoc(doc(db, 'users', safeUid, 'sortRules', oldDoc.id));
      }
    }

    for (const rule of rules.slice(0, 50)) {
      const ruleId = sanitizeId(rule.id);
      const ref = doc(db, 'users', safeUid, 'sortRules', ruleId);
      const existingDoc = await getDoc(ref);
      const safeCategory =
        rule.targetCategory.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64) || 'General_Files';
      const safeName = rule.name.trim().slice(0, 100) || 'Sorting Rule';
      const safePriority = Math.min(99, Math.max(1, Math.round(rule.priority || 1)));

      if (existingDoc.exists()) {
        await updateDoc(ref, {
          name: safeName,
          priority: safePriority,
          targetCategory: safeCategory,
          keywords: sanitizeStringList(rule.keywords),
          extensions: sanitizeStringList(rule.extensions),
          pathSegments: sanitizeStringList(rule.pathSegments),
          enabled: Boolean(rule.enabled),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: safeUid,
          name: safeName,
          priority: safePriority,
          targetCategory: safeCategory,
          keywords: sanitizeStringList(rule.keywords),
          extensions: sanitizeStringList(rule.extensions),
          pathSegments: sanitizeStringList(rule.pathSegments),
          enabled: Boolean(rule.enabled),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colPath);
  }
}

export async function loadCloudAuditLogs(uid: string): Promise<CloudAuditEntry[]> {
  const safeUid = sanitizeId(uid);
  const colPath = `users/${safeUid}/operationLogs`;

  try {
    const q = query(
      collection(db, 'users', safeUid, 'operationLogs'),
      where('ownerId', '==', safeUid),
      orderBy('createdAt', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const ts = d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now();
      return {
        id: docSnap.id,
        module: (d.module as CloudAuditEntry['module']) || 'DEDUP',
        description: String(d.description || ''),
        affectedCount: typeof d.affectedCount === 'number' ? d.affectedCount : 0,
        createdAtMs: ts,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function recordCloudAuditEntry(
  uid: string,
  module: CloudAuditEntry['module'],
  description: string,
  affectedCount: number
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const logId = sanitizeId(`log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `users/${safeUid}/operationLogs/${logId}`;

  try {
    await setDoc(doc(db, 'users', safeUid, 'operationLogs', logId), {
      ownerId: safeUid,
      module,
      description: description.trim().slice(0, 240) || 'Batch operation completed',
      affectedCount: Math.min(100000, Math.max(0, Math.round(affectedCount))),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
