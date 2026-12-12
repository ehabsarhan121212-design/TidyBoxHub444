import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Download, FileText, Layers } from 'lucide-react';
import { formatBytes, triggerBlobDownload } from '../engine/localIo';
import { extractPdfTextUtf8, mergePdfFiles } from '../engine/pdfProcessor';
import { VirtualFile } from '../types/tidybox';

interface PdfViewProps {
  files: VirtualFile[];
  dryRun: boolean;
  onAddMergedPdf: (name: string, bytes: Uint8Array, pageCount: number) => void;
  onLog: (
    module: 'PDF',
    level: 'info' | 'success' | 'warn' | 'error' | 'dry-run',
    message: string
  ) => void;
}

export const PdfView: React.FC<PdfViewProps> = ({ files, dryRun, onAddMergedPdf, onLog }) => {
  const pdfFiles = useMemo(
    () => files.filter((f) => f.extension.toLowerCase() === 'pdf'),
    [files]
  );

  const [mergeOrderIds, setMergeOrderIds] = useState<string[]>([]);
  const [mergedFilename, setMergedFilename] = useState('Merged_TidyBox_Document.pdf');
  const [extractTargetId, setExtractTargetId] = useState<string>('');
  const [extractedText, setExtractedText] = useState<string>('');
  const [extractedMeta, setExtractedMeta] = useState<{ name: string; pages: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const activeMergeFiles = useMemo(() => {
    const map = new Map(pdfFiles.map((f) => [f.id, f]));
    return mergeOrderIds.map((id) => map.get(id)).filter((f): f is VirtualFile => Boolean(f));
  }, [pdfFiles, mergeOrderIds]);

  const toggleMergeSelect = (id: string) => {
    setMergeOrderIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const moveMergeItem = (index: number, delta: -1 | 1) => {
    const next = [...mergeOrderIds];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setMergeOrderIds(next);
  };

  const handleMerge = async () => {
    if (activeMergeFiles.length < 2) return;
    setBusy(true);
    try {
      const cleanName = mergedFilename.trim().endsWith('.pdf')
        ? mergedFilename.trim()
        : `${mergedFilename.trim() || 'Merged_Document'}.pdf`;

      if (dryRun) {
        onLog(
          'PDF',
          'dry-run',
          `[DRY-RUN] Would merge ${activeMergeFiles.length} PDFs (${activeMergeFiles.map((f) => f.name).join(' + ')}) into ${cleanName}`
        );
        return;
      }

      const { bytes, pageCount } = await mergePdfFiles(activeMergeFiles);
      onAddMergedPdf(cleanName, bytes, pageCount);
      triggerBlobDownload(bytes, cleanName, 'application/pdf');
    } catch (err) {
      onLog('PDF', 'error', err instanceof Error ? err.message : 'PDF merge failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExtractText = async (file: VirtualFile) => {
    setBusy(true);
    setExtractTargetId(file.id);
    try {
      const result = await extractPdfTextUtf8(file.data);
      setExtractedText(result.text);
      setExtractedMeta({ name: file.name, pages: result.pageCount });
      onLog(
        'PDF',
        'success',
        `Extracted UTF-8 text from ${file.name} (${result.pageCount} page${result.pageCount === 1 ? '' : 's'}, ${result.text.length} chars) locally.`
      );
    } catch (err) {
      onLog('PDF', 'error', err instanceof Error ? err.message : 'UTF-8 PDF extraction failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          On-Device PDF Studio
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Merge multiple PDFs into a single document or extract full UTF-8 text locally using
          client-side PDF parsing. Zero external server uploads.
        </p>
      </div>

      {pdfFiles.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <FileText className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
            No PDF files in the current workspace
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Upload PDF files in Workspace &amp; Files or load the Sample Kit to test merging and
            UTF-8 extraction.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Left: Multi-file PDF Merger */}
          <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Multi-File PDF Merger
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select 2 or more PDFs and arrange page sequence
                </p>
              </div>
              <Layers className="h-4 w-4 text-slate-400" />
            </div>

            <div className="mt-4 space-y-2">
              {pdfFiles.map((file) => {
                const orderIdx = mergeOrderIds.indexOf(file.id);
                const selected = orderIdx >= 0;
                return (
                  <div
                    key={file.id}
                    className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-xs ${
                      selected
                        ? 'border-blue-600 bg-blue-50/40 dark:border-blue-500 dark:bg-blue-950/20'
                        : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950'
                    }`}
                  >
                    <label className="flex flex-1 cursor-pointer items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleMergeSelect(file.id)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                          {file.name}
                        </div>
                        <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatBytes(file.size)} · {file.path}
                        </div>
                      </div>
                    </label>
                    {selected && (
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="mr-1 font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                          #{orderIdx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => moveMergeItem(orderIdx, -1)}
                          disabled={orderIdx === 0}
                          className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveMergeItem(orderIdx, 1)}
                          disabled={orderIdx === mergeOrderIds.length - 1}
                          className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Output Filename
                </label>
                <input
                  type="text"
                  value={mergedFilename}
                  onChange={(e) => setMergedFilename(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <button
                type="button"
                onClick={handleMerge}
                disabled={activeMergeFiles.length < 2 || busy}
                className="w-full rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                {dryRun
                  ? `Simulate PDF Merge (${activeMergeFiles.length} selected)`
                  : `Merge ${activeMergeFiles.length} PDFs & Download`}
              </button>
            </div>
          </div>

          {/* Right: On-Device UTF-8 Text Extractor */}
          <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  On-Device UTF-8 Text Extractor
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Extract full selectable text locally to UTF-8 TXT
                </p>
              </div>
              <FileText className="h-4 w-4 text-slate-400" />
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {pdfFiles.map((file) => (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => handleExtractText(file)}
                  disabled={busy}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    extractTargetId === file.id
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {file.name}
                </button>
              ))}
            </div>

            <div className="mt-4">
              {extractedMeta ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>
                      {extractedMeta.name} · {extractedMeta.pages} page
                      {extractedMeta.pages === 1 ? '' : 's'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const txtName = extractedMeta.name.replace(/\.pdf$/i, '') + '.txt';
                        triggerBlobDownload(
                          new TextEncoder().encode(extractedText),
                          txtName,
                          'text/plain;charset=utf-8'
                        );
                      }}
                      className="inline-flex items-center gap-1.5 font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download UTF-8 TXT
                    </button>
                  </div>
                  <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                    {extractedText}
                  </pre>
                </div>
              ) : (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  Select any PDF above to inspect and download its UTF-8 text stream locally.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
