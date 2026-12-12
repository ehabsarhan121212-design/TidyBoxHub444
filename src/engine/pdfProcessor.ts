import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { VirtualFile } from '../types/tidybox';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/**
 * Generates a real binary PDF locally using pdf-lib.
 */
export async function createPdfBytes(title: string, paragraphs: string[]): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([612, 792]);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  let y = 730;
  page.drawText(title, {
    x: 54,
    y,
    size: 18,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  y -= 28;

  for (const line of paragraphs) {
    const wrapped = line.match(/.{1,82}(\s|$)/g) || [line];
    for (const segment of wrapped) {
      if (y < 60) break;
      page.drawText(segment.trim(), {
        x: 54,
        y,
        size: 11,
        font: fontRegular,
        color: rgb(0.2, 0.25, 0.33),
      });
      y -= 17;
    }
    y -= 8;
  }

  return pdfDoc.save();
}

/**
 * Merges multiple PDF VirtualFiles sequentially on-device using pdf-lib.
 */
export async function mergePdfFiles(files: VirtualFile[]): Promise<{
  bytes: Uint8Array;
  pageCount: number;
}> {
  if (files.length < 2) {
    throw new Error('Select at least 2 PDF files to merge.');
  }

  const mergedPdf = await PDFDocument.create();
  let totalPages = 0;

  for (const file of files) {
    const srcPdf = await PDFDocument.load(file.data, { ignoreEncryption: true });
    const indices = srcPdf.getPageIndices();
    const copiedPages = await mergedPdf.copyPages(srcPdf, indices);
    copiedPages.forEach((p) => {
      mergedPdf.addPage(p);
      totalPages++;
    });
  }

  const bytes = await mergedPdf.save();
  return { bytes, pageCount: totalPages };
}

/**
 * Fallback lightweight PDF literal string parser if worker decoding fails.
 */
function fallbackExtractPdfStrings(data: Uint8Array): string {
  const raw = new TextDecoder('latin1').decode(data);
  const matches = raw.match(/\(([^()\\]{2,120})\)\s*Tj/g) || [];
  const lines = matches.map((m) => m.replace(/^\(|\)\s*Tj$/g, ''));
  return lines.join('\n').trim();
}

/**
 * Extracts UTF-8 text from a PDF strictly on-device via pdfjs-dist.
 */
export async function extractPdfTextUtf8(data: Uint8Array): Promise<{
  text: string;
  pageCount: number;
  pages: string[];
}> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);

  try {
    const loadingTask = pdfjsLib.getDocument({ data: copy });
    const pdf = await loadingTask.promise;
    const pages: string[] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const strings = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .filter(Boolean);
      pages.push(strings.join(' ').replace(/\s+/g, ' ').trim());
    }

    const fullText = pages
      .map((p, idx) => `--- Page ${idx + 1} ---\n${p}`)
      .join('\n\n')
      .trim();

    return {
      text: fullText || fallbackExtractPdfStrings(data),
      pageCount: pdf.numPages,
      pages,
    };
  } catch {
    const fallback = fallbackExtractPdfStrings(data);
    return {
      text: fallback || '[No embedded UTF-8 text stream found — scanned PDF candidates can be indexed in AI Search & OCR]',
      pageCount: 1,
      pages: [fallback],
    };
  }
}
