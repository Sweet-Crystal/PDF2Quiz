import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// 使用 Vite 本地打包的 worker 资源，兼容离线与 Capacitor Android WebView
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export const MAX_PDF_PAGES = 500;
export const MAX_PDF_BYTES = 100 * 1024 * 1024; // 100MB

interface TextFragment {
  str: string;
  x: number;
  y: number;
  w: number;
}

function groupFragmentsIntoLines(frags: TextFragment[]): string[] {
  if (frags.length === 0) return [];
  // PDF 坐标系 y 向上增大，所以从大到小排序（从上到下）
  const sorted = [...frags].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: TextFragment[][] = [];

  for (const f of sorted) {
    const lastRow = rows[rows.length - 1];
    if (!lastRow || Math.abs(lastRow[0].y - f.y) > 4.5) {
      rows.push([f]);
    } else {
      lastRow.push(f);
    }
  }

  return rows
    .map((row) => {
      row.sort((a, b) => a.x - b.x);
      let line = '';
      let prevEndX: number | null = null;
      for (const f of row) {
        if (prevEndX !== null && f.x - prevEndX > 4 && !line.endsWith(' ') && !f.str.startsWith(' ')) {
          line += ' ';
        }
        line += f.str;
        prevEndX = f.x + f.w;
      }
      return line.trim();
    })
    .filter(Boolean);
}

/**
 * 智能分栏提取：自动识别 1 / 2 / 3 栏排版（如医学考试题库 PDF），
 * 确保按“第 1 栏从上到下 → 第 2 栏从上到下 → 第 3 栏从上到下”的顺序提取文本。
 */
function extractColumnOrderedText(items: any[], pageWidth: number): string {
  const frags: TextFragment[] = [];
  for (const raw of items) {
    if (!raw || !('str' in raw)) continue;
    const str = String(raw.str || '');
    if (!str.trim()) continue;
    const transform = raw.transform || [1, 0, 0, 1, 0, 0];
    frags.push({
      str,
      x: Number(transform[4]) || 0,
      y: Number(transform[5]) || 0,
      w: Number(raw.width) || 0,
    });
  }

  if (frags.length === 0) return '';

  // 检测是否存在明显的 3 栏或 2 栏空白间隙
  const countInBand = (startFrac: number, endFrac: number) => {
    const lo = pageWidth * startFrac;
    const hi = pageWidth * endFrac;
    return frags.filter((f) => f.x >= lo && f.x < hi).length;
  };

  // 先尝试检测 3 栏（间隙通常位于 30%~37% 和 63%~70% 附近）
  const left3 = countInBand(0.0, 0.31);
  const mid3 = countInBand(0.32, 0.64);
  const right3 = countInBand(0.65, 1.0);
  const gap3A = frags.filter((f) => f.x > pageWidth * 0.29 && f.x < pageWidth * 0.34).length;
  const gap3B = frags.filter((f) => f.x > pageWidth * 0.62 && f.x < pageWidth * 0.67).length;

  // 若三栏都有大量文本，且行起始 x 分布在三个区段
  const total = frags.length;
  if (
    total > 40 &&
    left3 > total * 0.12 &&
    mid3 > total * 0.12 &&
    right3 > total * 0.12 &&
    gap3A < total * 0.08 &&
    gap3B < total * 0.08
  ) {
    const col1 = frags.filter((f) => f.x < pageWidth * 0.335);
    const col2 = frags.filter((f) => f.x >= pageWidth * 0.335 && f.x < pageWidth * 0.665);
    const col3 = frags.filter((f) => f.x >= pageWidth * 0.665);
    return [
      ...groupFragmentsIntoLines(col1),
      ...groupFragmentsIntoLines(col2),
      ...groupFragmentsIntoLines(col3),
    ].join('\n');
  }

  // 检测 2 栏
  const left2 = countInBand(0.0, 0.46);
  const right2 = countInBand(0.51, 1.0);
  const gap2 = frags.filter((f) => f.x > pageWidth * 0.46 && f.x < pageWidth * 0.51).length;
  if (total > 30 && left2 > total * 0.2 && right2 > total * 0.2 && gap2 < total * 0.05) {
    const col1 = frags.filter((f) => f.x < pageWidth * 0.49);
    const col2 = frags.filter((f) => f.x >= pageWidth * 0.49);
    return [...groupFragmentsIntoLines(col1), ...groupFragmentsIntoLines(col2)].join('\n');
  }

  // 默认单栏
  return groupFragmentsIntoLines(frags).join('\n');
}

/**
 * 将 PDF 文件按页提取纯文本（自动兼容单栏 / 双栏 / 三栏排版）。
 */
export async function extractPdfPages(
  blob: Blob,
  onProgress?: (current: number, total: number) => void
): Promise<{ pageCount: number; pages: ExtractedPage[] }> {
  const arrayBuffer = await blob.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;

  try {
    const pageCount = pdf.numPages;
    if (pageCount > MAX_PDF_PAGES) {
      throw new Error(`PDF 共 ${pageCount} 页，超过单文件上限 ${MAX_PDF_PAGES} 页`);
    }

    const pages: ExtractedPage[] = [];
    for (let i = 1; i <= pageCount; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      const text = extractColumnOrderedText(textContent.items as any[], viewport.width);
      pages.push({
        pageNumber: i,
        text: text.trim(),
      });
      onProgress?.(i, pageCount);
    }

    return { pageCount, pages };
  } finally {
    await pdf.destroy();
  }
}

export async function loadPdfDocument(blob: Blob): Promise<pdfjsLib.PDFDocumentProxy> {
  const arrayBuffer = await blob.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  return loadingTask.promise;
}
