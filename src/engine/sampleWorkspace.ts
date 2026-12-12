import { VirtualFile } from '../types/tidybox';
import { computeChunk8kHash, computeFullSha256 } from './hashing';
import { embedPngTextChunk, indexFileLocally } from './localAiSearch';
import { createPdfBytes } from './pdfProcessor';

async function canvasToUint8Array(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg',
  quality?: number
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode sample canvas asset.'));
          return;
        }
        const buf = await blob.arrayBuffer();
        resolve(new Uint8Array(buf));
      },
      mimeType,
      quality
    );
  });
}

function drawSunsetLandscape(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;

  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.65);
  sky.addColorStop(0, '#1e293b');
  sky.addColorStop(0.5, '#ea580c');
  sky.addColorStop(1, '#fbbf24');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Sun disc
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(width * 0.68, height * 0.44, width * 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Mountain ridge
  ctx.fillStyle = '#312e81';
  ctx.beginPath();
  ctx.moveTo(0, height * 0.68);
  ctx.lineTo(width * 0.25, height * 0.48);
  ctx.lineTo(width * 0.48, height * 0.62);
  ctx.lineTo(width * 0.76, height * 0.45);
  ctx.lineTo(width, height * 0.64);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  // Water reflection
  const sea = ctx.createLinearGradient(0, height * 0.68, 0, height);
  sea.addColorStop(0, '#1e1b4b');
  sea.addColorStop(1, '#0f172a');
  ctx.fillStyle = sea;
  ctx.fillRect(0, height * 0.68, width, height * 0.32);

  return c;
}

function drawReceiptScan(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 480;
  c.height = 640;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(32, 28, c.width - 64, c.height - 56);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 22px monospace';
  ctx.fillText('METRO HARDWARE SUPPLY', 56, 78);

  ctx.font = '14px monospace';
  ctx.fillStyle = '#334155';
  ctx.fillText('INVOICE #MH-2026-0842', 56, 112);
  ctx.fillText('DATE: 2026-11-18  14:22', 56, 134);

  ctx.beginPath();
  ctx.moveTo(56, 156);
  ctx.lineTo(c.width - 56, 156);
  ctx.stroke();

  const items = [
    ['NVMe Enclosure USB4', '$64.00'],
    ['CAT6A Shielded Cable 5m', '$18.50'],
    ['Thermal Pad Kit 2mm', '$12.00'],
    ['Sales Tax (8.25%)', '$7.80'],
  ];
  let y = 192;
  for (const [label, price] of items) {
    ctx.fillText(label, 56, y);
    ctx.fillText(price, 340, y);
    y += 32;
  }

  ctx.beginPath();
  ctx.moveTo(56, y + 10);
  ctx.lineTo(c.width - 56, y + 10);
  ctx.stroke();

  ctx.font = 'bold 18px monospace';
  ctx.fillStyle = '#0f172a';
  ctx.fillText('TOTAL PAID', 56, y + 48);
  ctx.fillText('$102.30', 330, y + 48);

  return c;
}

function drawPassportScan(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 420;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(24, 24, c.width - 48, 56);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('IDENTITY VERIFICATION CARD · SPECIMEN', 44, 58);

  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(44, 108, 150, 190);
  ctx.fillStyle = '#475569';
  ctx.font = '13px monospace';
  ctx.fillText('PHOTO ID', 84, 205);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 15px monospace';
  ctx.fillText('HOLDER: ELENA VANCE', 224, 130);
  ctx.font = '14px monospace';
  ctx.fillText('DOC NO: ID-99402-TBH', 224, 164);
  ctx.fillText('ISSUED: 2024-03-10', 224, 194);
  ctx.fillText('EXPIRY: 2034-03-10', 224, 224);
  ctx.fillText('STATUS: VERIFIED LOCAL', 224, 254);

  ctx.fillStyle = '#334155';
  ctx.fillText('P<USAVANCE<<ELENA<<<<<<<<<<<<<<<<<<<<<<<', 44, 354);
  ctx.fillText('ID99402TBH8USA9004122F3403109<<<<<<<<<<04', 44, 378);

  return c;
}

function drawDarkArchitecture(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 600;
  c.height = 450;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, c.width, c.height);

  // Brutalist concrete facade geometry
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(80, 60, 210, 390);
  ctx.fillStyle = '#111827';
  ctx.fillRect(290, 120, 220, 330);

  ctx.fillStyle = '#334155';
  for (let row = 90; row < 400; row += 48) {
    ctx.fillRect(105, row, 44, 22);
    ctx.fillRect(168, row, 44, 22);
    ctx.fillRect(231, row, 36, 22);
  }

  ctx.fillStyle = '#475569';
  for (let row = 150; row < 400; row += 52) {
    ctx.fillRect(320, row, 150, 14);
  }

  return c;
}

export async function generateSampleWorkspace(): Promise<{
  files: VirtualFile[];
  emptyDirs: string[];
}> {
  const sunsetHiResBytes = await canvasToUint8Array(drawSunsetLandscape(800, 500), 'image/png');
  const sunsetCompressedBytes = await canvasToUint8Array(
    drawSunsetLandscape(480, 300),
    'image/jpeg',
    0.72
  );

  const rawReceiptBytes = await canvasToUint8Array(drawReceiptScan(), 'image/png');
  const receiptBytes = embedPngTextChunk(
    rawReceiptBytes,
    'OCR',
    'METRO HARDWARE SUPPLY INVOICE #MH-2026-0842 DATE 2026-11-18 NVMe Enclosure USB4 $64.00 Sales Tax $7.80 TOTAL PAID $102.30'
  );

  const rawIdBytes = await canvasToUint8Array(drawPassportScan(), 'image/png');
  const idBytes = embedPngTextChunk(
    rawIdBytes,
    'OCR',
    'IDENTITY VERIFICATION CARD HOLDER ELENA VANCE PASSPORT DOC NO ID-99402-TBH ISSUED 2024-03-10 EXPIRY 2034-03-10'
  );

  const archBytes = await canvasToUint8Array(drawDarkArchitecture(), 'image/png');

  const ndaPdfBytes = await createPdfBytes('MUTUAL NON-DISCLOSURE AGREEMENT (2026)', [
    'This Mutual Non-Disclosure Agreement is entered into on November 12, 2026 between Northstar Systems LLC and TidyBoxHub Local Operations.',
    '1. Confidential Information: All source code, local cryptographic keys, and architectural specifications disclosed locally remain strictly proprietary.',
    '2. Zero-Cloud Clause: Neither party shall upload raw workspace documents to external cloud storage endpoints.',
    'Signed: Elena Vance, Principal Architect.',
  ]);

  const invoicePdfBytes = await createPdfBytes('UTILITY & FIBER INVOICE — MARCH 2026', [
    'Account Number: 8840-221-90',
    'Billing Period: March 1, 2026 - March 31, 2026',
    'Symmetric Fiber 2Gbps Service: $89.00',
    'Static IPv4 Allocation: $10.00',
    'Total Amount Due: $99.00 — PAID VIA LOCAL AUTOPAY.',
  ]);

  const notesBytes = new TextEncoder().encode(
    'TidyBoxHub Local Cleanup Checklist\n- Verify SHA-256 duplicates before pruning\n- Route tax receipts to Media_and_Scans\n- Archive signed NDAs inside AES-256-GCM Vault\n'
  );

  const specs: Array<{
    name: string;
    directory: string;
    mimeType: string;
    extension: string;
    data: Uint8Array;
    lastModified: number;
  }> = [
    {
      name: 'Sunset_Horizon_RAW.png',
      directory: 'Camera/2026/Vacations',
      mimeType: 'image/png',
      extension: 'png',
      data: sunsetHiResBytes,
      lastModified: Date.now() - 1000 * 60 * 60 * 24 * 12,
    },
    {
      name: 'Sunset_Horizon_compressed(1).jpg',
      directory: 'Downloads/Shared',
      mimeType: 'image/jpeg',
      extension: 'jpg',
      data: sunsetCompressedBytes,
      lastModified: Date.now() - 1000 * 60 * 60 * 24 * 2,
    },
    {
      name: 'Hardware_Receipt_Nov2026.png',
      directory: 'Downloads/2026/Tax/Receipts',
      mimeType: 'image/png',
      extension: 'png',
      data: receiptBytes,
      lastModified: Date.now() - 1000 * 60 * 60 * 24 * 18,
    },
    {
      name: 'Hardware_Receipt_Nov2026_copy.png',
      directory: 'Desktop/Unsorted_Scans',
      mimeType: 'image/png',
      extension: 'png',
      data: receiptBytes, // Exact byte-for-byte duplicate!
      lastModified: Date.now() - 1000 * 60 * 60 * 24 * 1,
    },
    {
      name: 'Passport_ID_Scan.png',
      directory: 'Documents/Personal/IDs',
      mimeType: 'image/png',
      extension: 'png',
      data: idBytes,
      lastModified: Date.now() - 1000 * 60 * 60 * 24 * 45,
    },
    {
      name: 'Brutalist_Concrete_Night.png',
      directory: 'Camera/2026/Architecture',
      mimeType: 'image/png',
      extension: 'png',
      data: archBytes,
      lastModified: Date.now() - 1000 * 60 * 60 * 24 * 8,
    },
    {
      name: 'Signed_NDA_2026.pdf',
      directory: 'Documents/Contracts',
      mimeType: 'application/pdf',
      extension: 'pdf',
      data: ndaPdfBytes,
      lastModified: Date.now() - 1000 * 60 * 60 * 24 * 28,
    },
    {
      name: 'Signed_NDA_2026 (1).pdf',
      directory: 'Downloads/Email_Attachments',
      mimeType: 'application/pdf',
      extension: 'pdf',
      data: ndaPdfBytes, // Exact byte-for-byte PDF duplicate!
      lastModified: Date.now() - 1000 * 60 * 60 * 24 * 4,
    },
    {
      name: 'Utility_Invoice_March.pdf',
      directory: 'Downloads/2026/Billing',
      mimeType: 'application/pdf',
      extension: 'pdf',
      data: invoicePdfBytes,
      lastModified: Date.now() - 1000 * 60 * 60 * 24 * 9,
    },
    {
      name: 'cleanup_notes_todo.txt',
      directory: 'Desktop/Notes',
      mimeType: 'text/plain',
      extension: 'txt',
      data: notesBytes,
      lastModified: Date.now() - 1000 * 60 * 60 * 24 * 3,
    },
  ];

  const files: VirtualFile[] = [];
  for (const s of specs) {
    const path = s.directory ? `${s.directory}/${s.name}` : s.name;
    const preHash8k = await computeChunk8kHash(s.data);
    const sha256 = await computeFullSha256(s.data);
    const baseFile: VirtualFile = {
      id: `file-${crypto.randomUUID()}`,
      name: s.name,
      path,
      directory: s.directory,
      size: s.data.byteLength,
      mimeType: s.mimeType,
      extension: s.extension,
      lastModified: s.lastModified,
      data: s.data,
      preHash8k,
      sha256,
    };
    const indexed = await indexFileLocally(baseFile);
    files.push(indexed);
  }

  const emptyDirs = [
    'Downloads/Temp_Cache/Extracted',
    'Downloads/Old_Backups/2024/Empty_Archive',
    'Desktop/Staging_Empty',
  ];

  return { files, emptyDirs };
}
