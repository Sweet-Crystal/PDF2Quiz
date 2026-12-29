import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCcw, X } from 'lucide-react';
import type * as pdfjsLib from 'pdfjs-dist';
import { db } from '../db';
import { loadPdfDocument } from '../lib/pdf';

interface PdfViewerModalProps {
  bankId: string;
  initialPage: number;
  onClose: () => void;
}

export function PdfViewerModal({ bankId, initialPage, onClose }: PdfViewerModalProps) {
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(Math.max(1, initialPage));
  const [pageCount, setPageCount] = useState(0);
  const [scale, setScale] = useState(1.25);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const pinchDistRef = useRef<number | null>(null);
  const pinchScaleRef = useRef<number>(1.25);

  useEffect(() => {
    let active = true;
    let docInstance: pdfjsLib.PDFDocumentProxy | null = null;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const record = await db.pdfs.get(bankId);
        if (!record) {
          throw new Error('未找到原始 PDF 文件');
        }
        const doc = await loadPdfDocument(record.blob);
        docInstance = doc;
        if (!active) {
          await doc.destroy();
          return;
        }
        setPdfDoc(doc);
        setPageCount(doc.numPages);
        setPageNum((p) => Math.min(doc.numPages, Math.max(1, p)));
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'PDF 加载失败');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
      renderTaskRef.current?.cancel();
      if (docInstance) {
        docInstance.destroy().catch(() => {});
      }
    };
  }, [bankId]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;

    async function renderPage() {
      if (!pdfDoc || !canvasRef.current) return;
      renderTaskRef.current?.cancel();
      setRendering(true);
      setError(null);
      try {
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const task = page.render({ canvasContext: ctx, viewport });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err: any) {
        if (err?.name !== 'RenderingCancelledException' && !cancelled) {
          setError(err instanceof Error ? err.message : '页面渲染失败');
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }

    renderPage();
    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
    };
  }, [pdfDoc, pageNum, scale]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchDistRef.current = Math.hypot(dx, dy);
      pinchScaleRef.current = scale;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchDistRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchDistRef.current;
      const next = Math.min(3.5, Math.max(0.6, pinchScaleRef.current * ratio));
      setScale(Number(next.toFixed(2)));
    }
  };

  const handleTouchEnd = () => {
    pinchDistRef.current = null;
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink-900/95 text-white">
      {/* 顶部栏 */}
      <header className="safe-top flex items-center justify-between border-b border-white/10 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">原 PDF 核对</span>
          {pageCount > 0 && (
            <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs">
              第 {pageNum} / {pageCount} 页
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
          aria-label="关闭"
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      {/* 画布区域 */}
      <div
        className="soft-scroll relative flex-1 overflow-auto p-3"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {loading && (
          <div className="flex h-full items-center justify-center text-sm text-white/70">
            正在加载 PDF…
          </div>
        )}
        {error && !loading && (
          <div className="mx-auto mt-16 max-w-sm rounded-xl bg-rose-500/20 p-4 text-center text-sm text-rose-100">
            {error}
          </div>
        )}
        {!loading && !error && (
          <div className="flex min-h-full items-start justify-center">
            <div className="relative rounded-md bg-white shadow-2xl">
              <canvas ref={canvasRef} className="block max-w-none rounded-md" />
              {rendering && (
                <div className="pointer-events-none absolute right-2 top-2 rounded bg-black/50 px-2 py-0.5 text-[11px] text-white">
                  渲染中…
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 底部翻页与缩放栏 */}
      <footer className="safe-bottom flex items-center justify-between border-t border-white/10 bg-ink-900 px-3 py-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={pageNum <= 1}
            onClick={() => setPageNum((p) => Math.max(1, p - 1))}
            className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
            上一页
          </button>
          <button
            type="button"
            disabled={pageCount === 0 || pageNum >= pageCount}
            onClick={() => setPageNum((p) => Math.min(pageCount, p + 1))}
            className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium disabled:opacity-35"
          >
            下一页
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.6, Number((s - 0.25).toFixed(2))))}
            className="rounded-lg bg-white/10 p-1.5"
            aria-label="缩小"
          >
            <Minus className="h-4 w-4" />
          </button>
          <span className="min-w-[44px] text-center text-xs">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(3.5, Number((s + 0.25).toFixed(2))))}
            className="rounded-lg bg-white/10 p-1.5"
            aria-label="放大"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setScale(1.25)}
            className="rounded-lg bg-white/10 p-1.5"
            aria-label="重置缩放"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </footer>
    </div>
  );
}
