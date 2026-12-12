import { DuplicateGroup, VirtualFile } from '../types/tidybox';

function bufferToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Computes an 8KB preliminary chunk SHA-256 digest for fast collision screening.
 */
export async function computeChunk8kHash(data: Uint8Array): Promise<string> {
  const chunk = data.slice(0, 8192);
  const digest = await crypto.subtle.digest('SHA-256', chunk);
  return bufferToHex(digest);
}

/**
 * Computes full-file SHA-256 digest strictly on-device via Web Crypto API.
 */
export async function computeFullSha256(data: Uint8Array): Promise<string> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return bufferToHex(digest);
}

export function isImageMime(mimeType: string, extension: string): boolean {
  if (mimeType.startsWith('image/')) return true;
  return ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(extension.toLowerCase());
}

/**
 * Computes a 64-bit perceptual difference hash (dHash) using a 9x8 grayscale luminance
 * matrix on an offscreen canvas, plus visual feature metrics for local semantic indexing.
 */
export async function analyzeImageLocally(
  data: Uint8Array,
  mimeType: string
): Promise<{
  dHash: string;
  width: number;
  height: number;
  previewUrl: string;
  visualFeatures: {
    brightness: number;
    contrast: number;
    warmth: number;
    saturation: number;
    aspectRatio: number;
    edgeDensity: number;
  };
}> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const blob = new Blob([copy.buffer], { type: mimeType || 'image/png' });
  const previewUrl = URL.createObjectURL(blob);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width || 1;
      const height = img.naturalHeight || img.height || 1;

      // 1) 9x8 dHash canvas
      const dCanvas = document.createElement('canvas');
      dCanvas.width = 9;
      dCanvas.height = 8;
      const dCtx = dCanvas.getContext('2d', { willReadFrequently: true });

      // 2) 32x32 feature analysis canvas
      const fCanvas = document.createElement('canvas');
      fCanvas.width = 32;
      fCanvas.height = 32;
      const fCtx = fCanvas.getContext('2d', { willReadFrequently: true });

      if (!dCtx || !fCtx) {
        reject(new Error('Canvas 2D context unavailable for local dHash computation.'));
        return;
      }

      dCtx.drawImage(img, 0, 0, 9, 8);
      const dPixels = dCtx.getImageData(0, 0, 9, 8).data;

      const lum = new Float32Array(9 * 8);
      for (let i = 0; i < 9 * 8; i++) {
        const idx = i * 4;
        lum[i] = 0.299 * dPixels[idx] + 0.587 * dPixels[idx + 1] + 0.114 * dPixels[idx + 2];
      }

      let hashBigInt = 0n;
      let bitPos = 0n;
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const left = lum[y * 9 + x];
          const right = lum[y * 9 + x + 1];
          if (left > right) {
            hashBigInt |= 1n << bitPos;
          }
          bitPos += 1n;
        }
      }
      const dHash = hashBigInt.toString(16).padStart(16, '0');

      // Extract visual features on 32x32 grid
      fCtx.drawImage(img, 0, 0, 32, 32);
      const fPixels = fCtx.getImageData(0, 0, 32, 32).data;
      const n = 32 * 32;
      let sumLum = 0;
      let sumLumSq = 0;
      let sumWarm = 0;
      let sumSat = 0;
      let edgeSum = 0;
      const fLum = new Float32Array(n);

      for (let i = 0; i < n; i++) {
        const idx = i * 4;
        const r = fPixels[idx] / 255;
        const g = fPixels[idx + 1] / 255;
        const b = fPixels[idx + 2] / 255;
        const l = 0.299 * r + 0.587 * g + 0.114 * b;
        fLum[i] = l;
        sumLum += l;
        sumLumSq += l * l;
        sumWarm += r - b;
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        sumSat += maxC > 0 ? (maxC - minC) / maxC : 0;
      }

      for (let y = 0; y < 31; y++) {
        for (let x = 0; x < 31; x++) {
          const cur = fLum[y * 32 + x];
          const dx = Math.abs(cur - fLum[y * 32 + x + 1]);
          const dy = Math.abs(cur - fLum[(y + 1) * 32 + x]);
          edgeSum += dx + dy;
        }
      }

      const brightness = sumLum / n;
      const variance = Math.max(0, sumLumSq / n - brightness * brightness);
      const contrast = Math.sqrt(variance);
      const warmth = sumWarm / n;
      const saturation = sumSat / n;
      const edgeDensity = Math.min(1, edgeSum / (31 * 31 * 0.6));

      resolve({
        dHash,
        width,
        height,
        previewUrl,
        visualFeatures: {
          brightness,
          contrast,
          warmth,
          saturation,
          aspectRatio: width / height,
          edgeDensity,
        },
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(previewUrl);
      reject(new Error('Failed to decode local image for perceptual hashing.'));
    };
    img.src = previewUrl;
  });
}

/**
 * Computes similarity percentage (0-100) between two 64-bit hex dHashes.
 */
export function computeDHashSimilarity(hexA: string, hexB: string): number {
  const a = BigInt('0x' + hexA);
  const b = BigInt('0x' + hexB);
  let xor = a ^ b;
  let dist = 0;
  while (xor > 0n) {
    dist += Number(xor & 1n);
    xor >>= 1n;
  }
  return Math.round(((64 - dist) / 64) * 1000) / 10;
}

/**
 * Automated "Best Original" retention scoring algorithm.
 * Prioritizes highest pixel resolution, lossless format, larger byte payload, and clean filenames.
 */
function scoreBestOriginal(file: VirtualFile): { score: number; reason: string } {
  let score = 0;
  const reasons: string[] = [];

  const pixels = (file.width || 0) * (file.height || 0);
  if (pixels > 0) {
    score += Math.log10(pixels) * 20;
    reasons.push(`${file.width}x${file.height}px`);
  }

  const ext = file.extension.toLowerCase();
  if (ext === 'png' || ext === 'tiff' || ext === 'bmp') {
    score += 18;
    reasons.push('lossless format');
  } else if (ext === 'pdf') {
    score += 12;
  }

  score += Math.log10(Math.max(10, file.size)) * 8;

  const lowerName = file.name.toLowerCase();
  if (/(\(\d+\)|_copy|copy_of|_dup|compressed|resized|small)/.test(lowerName)) {
    score -= 22;
  } else {
    score += 10;
    reasons.push('clean filename');
  }

  // Older modified timestamp often indicates original source
  score += Math.max(0, 5 - (Date.now() - file.lastModified) / (1000 * 60 * 60 * 24 * 365));

  return {
    score,
    reason: reasons.length > 0 ? `Retained for ${reasons.join(', ')}` : 'Highest quality & size payload',
  };
}

/**
 * Runs 2-stage exact byte deduplication (8KB chunk pre-screen -> full SHA-256)
 * followed by perceptual 64-bit dHash clustering for images.
 */
export async function runDeduplicationScan(
  files: VirtualFile[],
  dHashThreshold: number,
  includePerceptual: boolean
): Promise<{
  updatedFiles: VirtualFile[];
  groups: DuplicateGroup[];
  stats: {
    totalScanned: number;
    chunk8kComputed: number;
    fullShaComputed: number;
    dHashComputed: number;
  };
}> {
  let chunk8kComputed = 0;
  let fullShaComputed = 0;
  let dHashComputed = 0;

  // Ensure every file has 8KB preliminary hash
  const working: VirtualFile[] = [];
  for (const f of files) {
    let preHash8k = f.preHash8k;
    if (!preHash8k) {
      preHash8k = await computeChunk8kHash(f.data);
      chunk8kComputed++;
    }
    working.push({ ...f, preHash8k });
  }

  // Stage 1: Group by exact byte size + 8KB preliminary hash
  const candidateBuckets = new Map<string, VirtualFile[]>();
  for (const f of working) {
    const key = `${f.size}:${f.preHash8k}`;
    const list = candidateBuckets.get(key) || [];
    list.push(f);
    candidateBuckets.set(key, list);
  }

  const exactBuckets = new Map<string, VirtualFile[]>();
  for (const bucket of candidateBuckets.values()) {
    if (bucket.length > 1) {
      for (const f of bucket) {
        if (!f.sha256) {
          f.sha256 = await computeFullSha256(f.data);
          fullShaComputed++;
        }
        const shaList = exactBuckets.get(f.sha256) || [];
        shaList.push(f);
        exactBuckets.set(f.sha256, shaList);
      }
    }
  }

  const groups: DuplicateGroup[] = [];
  const exactMatchedIds = new Set<string>();

  for (const [sha, bucket] of exactBuckets.entries()) {
    if (bucket.length > 1) {
      const scored = bucket.map((f) => ({ file: f, ...scoreBestOriginal(f) }));
      scored.sort((a, b) => b.score - a.score);
      const best = scored[0];
      bucket.forEach((f) => exactMatchedIds.add(f.id));
      groups.push({
        id: `exact-${sha.slice(0, 12)}`,
        matchType: 'exact-sha256',
        similarity: 100,
        files: scored.map((s) => s.file),
        recommendedKeepId: best.file.id,
        reason: `Exact SHA-256 byte match (${sha.slice(0, 12)}…) · ${best.reason}`,
      });
    }
  }

  // Stage 2: Perceptual 64-bit dHash clustering on images
  if (includePerceptual) {
    const imageFiles: VirtualFile[] = [];
    for (const f of working) {
      if (isImageMime(f.mimeType, f.extension)) {
        if (!f.dHash) {
          try {
            const analysis = await analyzeImageLocally(f.data, f.mimeType);
            f.dHash = analysis.dHash;
            f.width = analysis.width;
            f.height = analysis.height;
            f.previewUrl = f.previewUrl || analysis.previewUrl;
            dHashComputed++;
          } catch {
            // Skip unreadable image bytes gracefully
          }
        }
        if (f.dHash) {
          imageFiles.push(f);
        }
      }
    }

    const visited = new Set<string>();
    for (let i = 0; i < imageFiles.length; i++) {
      const anchor = imageFiles[i];
      if (visited.has(anchor.id)) continue;

      const cluster: VirtualFile[] = [anchor];
      let minSim = 100;

      for (let j = i + 1; j < imageFiles.length; j++) {
        const candidate = imageFiles[j];
        if (visited.has(candidate.id)) continue;
        // Skip if both are already in the exact same SHA-256 group
        if (
          exactMatchedIds.has(anchor.id) &&
          exactMatchedIds.has(candidate.id) &&
          anchor.sha256 &&
          anchor.sha256 === candidate.sha256
        ) {
          continue;
        }
        const sim = computeDHashSimilarity(anchor.dHash!, candidate.dHash!);
        if (sim >= dHashThreshold) {
          cluster.push(candidate);
          minSim = Math.min(minSim, sim);
        }
      }

      if (cluster.length > 1) {
        cluster.forEach((c) => visited.add(c.id));
        const scored = cluster.map((f) => ({ file: f, ...scoreBestOriginal(f) }));
        scored.sort((a, b) => b.score - a.score);
        const best = scored[0];
        groups.push({
          id: `dhash-${anchor.dHash}-${i}`,
          matchType: 'perceptual-dhash',
          similarity: minSim,
          files: scored.map((s) => s.file),
          recommendedKeepId: best.file.id,
          reason: `64-bit dHash perceptual match (${minSim.toFixed(1)}%) · ${best.reason}`,
        });
      }
    }
  }

  return {
    updatedFiles: working,
    groups,
    stats: {
      totalScanned: working.length,
      chunk8kComputed,
      fullShaComputed,
      dHashComputed,
    },
  };
}
