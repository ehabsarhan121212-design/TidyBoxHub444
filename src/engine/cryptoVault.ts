import { VaultItem, VirtualFile } from '../types/tidybox';
import { computeFullSha256 } from './hashing';

const DB_NAME = 'tidyboxhub_local_vault';
const STORE_NAME = 'vault_items';
const DB_VERSION = 1;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function deriveAesGcmKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const saltCopy = new Uint8Array(salt.byteLength);
  saltCopy.set(salt);

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts a local file strictly on-device using PBKDF2-SHA256 + AES-256-GCM.
 */
export async function encryptFileToVault(
  file: VirtualFile,
  passphrase: string
): Promise<VaultItem> {
  if (!passphrase || passphrase.length < 4) {
    throw new Error('Passphrase must be at least 4 characters.');
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesGcmKey(passphrase, salt);

  const plainCopy = new Uint8Array(file.data.byteLength);
  plainCopy.set(file.data);

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plainCopy.buffer
  );

  const sha256Original = file.sha256 || (await computeFullSha256(file.data));

  return {
    id: `vault-${crypto.randomUUID()}`,
    originalName: file.name,
    originalPath: file.path,
    originalSize: file.size,
    mimeType: file.mimeType,
    encryptedAt: Date.now(),
    ivHex: bytesToHex(iv),
    saltHex: bytesToHex(salt),
    ciphertext,
    sha256Original,
  };
}

/**
 * Decrypts a vault entry back into plaintext Uint8Array using the user passphrase.
 * Throws if passphrase is invalid (AES-GCM authentication tag mismatch).
 */
export async function decryptVaultItem(
  item: VaultItem,
  passphrase: string
): Promise<Uint8Array> {
  const salt = hexToBytes(item.saltHex);
  const iv = hexToBytes(item.ivHex);
  const ivCopy = new Uint8Array(iv.byteLength);
  ivCopy.set(iv);

  const key = await deriveAesGcmKey(passphrase, salt);
  try {
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivCopy },
      key,
      item.ciphertext
    );
    return new Uint8Array(plainBuffer);
  } catch {
    throw new Error('Decryption failed: invalid passphrase or tampered AES-256-GCM tag.');
  }
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadVaultItemsFromDb(): Promise<VaultItem[]> {
  try {
    const db = await openVaultDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as VaultItem[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveVaultItemToDb(item: VaultItem): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteVaultItemFromDb(id: string): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
