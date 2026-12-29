import mammoth from 'mammoth';
import type { ExtractedPage } from './pdf';

export const MAX_DOCX_BYTES = 50 * 1024 * 1024; // 50MB
const CHARS_PER_VIRTUAL_PAGE = 2200;

/**
 * 纯前端读取 Word (.docx) 文档纯文本，并按段落边界切分为虚拟页，
 * 以便直接复用与 PDF 相同的分批 LLM 解析、重试与去重流程。
 */
export async function extractDocxPages(
  blob: Blob
): Promise<{ pageCount: number; pages: ExtractedPage[] }> {
  const arrayBuffer = await blob.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  const rawText = (result.value || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (rawText.length < 10) {
    throw new Error('未能从该 Word 文档中读取到有效文字内容');
  }

  const paragraphs = rawText.split(/\n+/);
  const pages: ExtractedPage[] = [];
  let buf: string[] = [];
  let bufLen = 0;

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    if (bufLen + trimmed.length > CHARS_PER_VIRTUAL_PAGE && buf.length > 0) {
      pages.push({
        pageNumber: pages.length + 1,
        text: buf.join('\n'),
      });
      buf = [trimmed];
      bufLen = trimmed.length;
    } else {
      buf.push(trimmed);
      bufLen += trimmed.length + 1;
    }
  }

  if (buf.length > 0) {
    pages.push({
      pageNumber: pages.length + 1,
      text: buf.join('\n'),
    });
  }

  return {
    pageCount: pages.length,
    pages,
  };
}
