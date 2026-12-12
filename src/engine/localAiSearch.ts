import { SemanticSearchResult, VirtualFile } from '../types/tidybox';
import { analyzeImageLocally, isImageMime } from './hashing';
import { extractPdfTextUtf8 } from './pdfProcessor';

/**
 * Concept anchors used to project visual features and extracted OCR/text
 * into a unified on-device semantic vector space (zero external model calls).
 */
const CONCEPT_ANCHORS: Array<{
  label: string;
  terms: string[];
  visualHint?: (v: {
    brightness: number;
    contrast: number;
    warmth: number;
    saturation: number;
    aspectRatio: number;
    edgeDensity: number;
  }) => number;
}> = [
  {
    label: 'legal-contract',
    terms: ['nda', 'contract', 'agreement', 'confidential', 'clause', 'party', 'signed', 'legal', 'counsel'],
  },
  {
    label: 'identity-document',
    terms: ['passport', 'license', 'identity', 'id', 'birth', 'citizen', 'dob', 'national', 'expiry'],
    visualHint: (v) => (v.brightness > 0.55 && v.edgeDensity > 0.16 && v.aspectRatio >= 1.2 ? 0.45 : 0),
  },
  {
    label: 'receipt-finance',
    terms: ['receipt', 'invoice', 'tax', 'total', 'subtotal', 'payment', 'usd', 'amount', 'utility', 'billing', 'paid'],
    visualHint: (v) => (v.brightness > 0.65 && v.saturation < 0.25 && v.edgeDensity > 0.15 ? 0.5 : 0),
  },
  {
    label: 'sunset-warm-landscape',
    terms: ['sunset', 'horizon', 'sky', 'golden', 'warm', 'beach', 'mountain', 'landscape', 'ocean', 'evening'],
    visualHint: (v) => (v.warmth > 0.08 && v.saturation > 0.3 ? 0.85 : 0),
  },
  {
    label: 'dark-architecture',
    terms: ['dark', 'night', 'monochrome', 'architecture', 'building', 'concrete', 'shadow', 'studio', 'minimal'],
    visualHint: (v) => (v.brightness < 0.38 && v.saturation < 0.35 ? 0.85 : 0),
  },
  {
    label: 'scanned-paper',
    terms: ['scan', 'scanned', 'ocr', 'paper', 'print', 'form', 'copy', 'document'],
    visualHint: (v) => (v.brightness > 0.68 && v.contrast > 0.14 ? 0.6 : 0),
  },
  {
    label: 'notes-code-data',
    terms: ['note', 'todo', 'json', 'csv', 'txt', 'markdown', 'config', 'summary', 'checklist'],
  },
];

/**
 * Extracts PNG tEXt metadata chunks (if embedded locally during scanning or generation).
 */
function extractPngTextChunks(data: Uint8Array): string {
  // Check PNG signature
  if (
    data.length < 24 ||
    data[0] !== 137 ||
    data[1] !== 80 ||
    data[2] !== 78 ||
    data[3] !== 71
  ) {
    return '';
  }

  const texts: string[] = [];
  let offset = 8;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const decoder = new TextDecoder('utf-8', { fatal: false });

  while (offset + 8 <= data.length) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      data[offset + 4],
      data[offset + 5],
      data[offset + 6],
      data[offset + 7]
    );
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + length;
    if (chunkEnd > data.length) break;

    if (type === 'tEXt') {
      const raw = data.slice(chunkStart, chunkEnd);
      const nullIdx = raw.indexOf(0);
      if (nullIdx >= 0) {
        const key = decoder.decode(raw.slice(0, nullIdx));
        const val = decoder.decode(raw.slice(nullIdx + 1));
        if (val.trim()) {
          texts.push(`${key}: ${val.trim()}`);
        }
      }
    }
    offset = chunkEnd + 4; // skip CRC
  }
  return texts.join('\n');
}

/**
 * Embeds a UTF-8 tEXt chunk into a PNG binary so local OCR/metadata persists inside the image itself.
 */
export function embedPngTextChunk(pngBytes: Uint8Array, keyword: string, text: string): Uint8Array {
  if (pngBytes.length < 24 || pngBytes[0] !== 137 || pngBytes[1] !== 80) {
    return pngBytes;
  }

  const encoder = new TextEncoder();
  const keyBytes = encoder.encode(keyword);
  const valBytes = encoder.encode(text);
  const payload = new Uint8Array(keyBytes.length + 1 + valBytes.length);
  payload.set(keyBytes, 0);
  payload[keyBytes.length] = 0;
  payload.set(valBytes, keyBytes.length + 1);

  const typeBytes = encoder.encode('tEXt');
  const chunkLen = payload.length;
  const chunk = new Uint8Array(12 + chunkLen);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, chunkLen, false);
  chunk.set(typeBytes, 4);
  chunk.set(payload, 8);

  // CRC32 over type + payload
  let crc = 0xffffffff;
  for (let i = 4; i < 8 + chunkLen; i++) {
    crc ^= chunk[i];
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 1) !== 0 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  view.setUint32(8 + chunkLen, (crc ^ 0xffffffff) >>> 0, false);

  // Insert right after IHDR (byte 33)
  const insertAt = 33;
  const out = new Uint8Array(pngBytes.length + chunk.length);
  out.set(pngBytes.slice(0, insertAt), 0);
  out.set(chunk, insertAt);
  out.set(pngBytes.slice(insertAt), insertAt + chunk.length);
  return out;
}

/**
 * Runs on-device OCR, PDF text extraction, and visual feature embedding on a file.
 */
export async function indexFileLocally(file: VirtualFile): Promise<VirtualFile> {
  const ext = file.extension.toLowerCase();
  let ocrText = file.ocrText || '';
  let dHash = file.dHash;
  let width = file.width;
  let height = file.height;
  let previewUrl = file.previewUrl;
  const semanticLabels: string[] = [];

  let visualFeatures:
    | {
        brightness: number;
        contrast: number;
        warmth: number;
        saturation: number;
        aspectRatio: number;
        edgeDensity: number;
      }
    | undefined;

  if (ext === 'pdf') {
    if (!ocrText) {
      const extracted = await extractPdfTextUtf8(file.data);
      ocrText = extracted.text;
    }
  } else if (['txt', 'md', 'json', 'csv', 'log', 'xml'].includes(ext)) {
    if (!ocrText) {
      ocrText = new TextDecoder('utf-8', { fatal: false }).decode(file.data).slice(0, 8000);
    }
  } else if (isImageMime(file.mimeType, ext)) {
    try {
      const analysis = await analyzeImageLocally(file.data, file.mimeType);
      dHash = analysis.dHash;
      width = analysis.width;
      height = analysis.height;
      previewUrl = previewUrl || analysis.previewUrl;
      visualFeatures = analysis.visualFeatures;

      const embeddedText = extractPngTextChunks(file.data);
      const descriptors: string[] = [];
      if (visualFeatures.brightness > 0.65 && visualFeatures.saturation < 0.25) {
        descriptors.push('high-luminance paper scan');
      } else if (visualFeatures.brightness < 0.38) {
        descriptors.push('low-key dark scene');
      }
      if (visualFeatures.warmth > 0.08 && visualFeatures.saturation > 0.3) {
        descriptors.push('warm golden-hour palette');
      }
      if (visualFeatures.edgeDensity > 0.16) {
        descriptors.push('dense horizontal text/line structure');
      }
      semanticLabels.push(...descriptors);

      if (embeddedText) {
        ocrText = ocrText ? ocrText : embeddedText;
      } else if (!ocrText) {
        ocrText = `[Image Optical Profile ${width}x${height}px · ${descriptors.join(', ') || 'raster image'}]`;
      }
    } catch {
      // Ignore invalid image decode
    }
  }

  // Compute semantic vector over CONCEPT_ANCHORS
  const corpus = `${file.name} ${file.path} ${ocrText}`.toLowerCase();
  const rawVec = CONCEPT_ANCHORS.map((anchor) => {
    let termScore = 0;
    for (const t of anchor.terms) {
      if (corpus.includes(t)) {
        termScore += 0.45;
      }
    }
    const visScore = visualFeatures && anchor.visualHint ? anchor.visualHint(visualFeatures) : 0;
    const combined = Math.min(1.5, termScore + visScore);
    if (combined >= 0.45 && !semanticLabels.includes(anchor.label)) {
      semanticLabels.push(anchor.label);
    }
    return combined;
  });

  // L2-normalize vector
  const norm = Math.sqrt(rawVec.reduce((acc, v) => acc + v * v, 0)) || 1;
  const semanticVector = rawVec.map((v) => v / norm);

  return {
    ...file,
    dHash,
    width,
    height,
    previewUrl,
    ocrText,
    semanticVector,
    semanticLabels,
  };
}

/**
 * Performs 100% local semantic + lexical search across indexed workspace files.
 */
export function searchSemanticLocally(
  files: VirtualFile[],
  query: string
): SemanticSearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return files.map((file) => ({
      file,
      score: 1,
      matchedSignals: file.semanticLabels || [],
    }));
  }

  const tokens = q.split(/\s+/).filter(Boolean);

  // Project query into concept space
  const qRaw = CONCEPT_ANCHORS.map((anchor) => {
    let score = 0;
    for (const tok of tokens) {
      if (anchor.label.includes(tok)) score += 0.8;
      if (anchor.terms.some((t) => t.includes(tok) || tok.includes(t))) {
        score += 0.65;
      }
    }
    return Math.min(1.5, score);
  });
  const qNorm = Math.sqrt(qRaw.reduce((acc, v) => acc + v * v, 0)) || 1;
  const qVec = qRaw.map((v) => v / qNorm);

  const results: SemanticSearchResult[] = [];

  for (const file of files) {
    const vec = file.semanticVector || CONCEPT_ANCHORS.map(() => 0);
    let cosine = 0;
    const matchedSignals: string[] = [];

    for (let i = 0; i < CONCEPT_ANCHORS.length; i++) {
      const prod = qVec[i] * (vec[i] || 0);
      cosine += prod;
      if (prod > 0.12) {
        matchedSignals.push(CONCEPT_ANCHORS[i].label);
      }
    }

    // Direct lexical match against filename, path, and extracted OCR text
    const haystack = `${file.name} ${file.path} ${file.ocrText || ''}`.toLowerCase();
    let lexicalBoost = 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) {
        lexicalBoost += 0.32;
        if (!matchedSignals.includes(`token:${tok}`)) {
          matchedSignals.push(`token:${tok}`);
        }
      }
    }

    const totalScore = Math.min(0.99, cosine * 0.68 + Math.min(0.45, lexicalBoost));
    if (totalScore > 0.12) {
      results.push({
        file,
        score: Math.round(totalScore * 100) / 100,
        matchedSignals: matchedSignals.slice(0, 4),
      });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}
