import { db, getSettings, recalculateBankStats } from '../db';
import type { ImportChunk, QuestionBank, QuestionItem, StoredQuestion } from '../types';
import { MAX_PDF_BYTES, extractPdfPages, type ExtractedPage } from './pdf';
import { MAX_DOCX_BYTES, extractDocxPages } from './docx';
import { extractDocPages } from './doc';
import { parsePagesLocally } from './localParser';
import { parseChunkWithLLM } from './llm';
import { createId, makeDedupKey, sleep } from './helpers';

export type ImportParseMode = 'local' | 'ai';

const PAGES_PER_CHUNK = 3; // 每 3 页为一批，避免单次输出截断
const PREV_CONTEXT_CHARS = 1200;
const MAX_RETRIES = 3;

export interface ImportProgressCallback {
  onPhase?: (msg: string) => void;
  onUpdate?: () => void;
}

function buildChunksFromPages(
  bankId: string,
  pages: ExtractedPage[],
  startIndex = 0,
  chunkIdPrefix = ''
): ImportChunk[] {
  const chunks: ImportChunk[] = [];
  let prevRawText = '';

  for (let i = 0; i < pages.length; i += PAGES_PER_CHUNK) {
    const slice = pages.slice(i, i + PAGES_PER_CHUNK);
    const startPage = slice[0].pageNumber;
    const endPage = slice[slice.length - 1].pageNumber;
    const chunkText = slice
      .map((p) => `--- PAGE ${p.pageNumber} ---\n${p.text || '(此页无可选中文本)'}`)
      .join('\n\n');

    const prevContext = prevRawText.slice(-PREV_CONTEXT_CHARS);
    prevRawText = chunkText;

    const index = startIndex + chunks.length;
    chunks.push({
      id: `${bankId}_${chunkIdPrefix}c${index}`,
      bankId,
      index,
      startPage,
      endPage,
      text: chunkText,
      prevContext,
      status: 'pending',
      attempts: 0,
      extractedCount: 0,
      updatedAt: Date.now(),
    });
  }
  return chunks;
}

function countSubQuestions(items: QuestionItem[]): number {
  let n = 0;
  for (const item of items) {
    n += item.type === 'case_group' ? item.subQuestions.length : 1;
  }
  return n;
}

async function runSingleChunkWithRetry(
  chunk: ImportChunk,
  cb?: ImportProgressCallback
): Promise<void> {
  const settings = await getSettings();
  let lastError = '';

  await db.chunks.update(chunk.id, { status: 'running', error: undefined, updatedAt: Date.now() });
  cb?.onUpdate?.();

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      await db.chunks.update(chunk.id, { attempts: attempt, updatedAt: Date.now() });
      const items = await parseChunkWithLLM(
        settings,
        chunk.text,
        chunk.prevContext,
        chunk.startPage,
        chunk.endPage
      );

      // 与已有题库去重（按题干前 40 字 + sourcePage）
      const existingRows = await db.questions.where('bankId').equals(chunk.bankId).toArray();
      const existingKeys = new Set(existingRows.map((r) => r.dedupKey));

      const toInsert: StoredQuestion[] = [];
      let localIdx = 0;
      for (const item of items) {
        const dedupKey = makeDedupKey(item);
        if (existingKeys.has(dedupKey)) continue;
        existingKeys.add(dedupKey);
        toInsert.push({
          id: item.id,
          bankId: chunk.bankId,
          chunkId: chunk.id,
          order: chunk.index * 10000 + localIdx,
          dedupKey,
          item,
        });
        localIdx++;
      }

      const extractedCount = countSubQuestions(toInsert.map((r) => r.item));

      await db.transaction('rw', [db.questions, db.chunks], async () => {
        // 先删掉同 chunkId 的旧记录（支持安全重跑）
        await db.questions.where('chunkId').equals(chunk.id).delete();
        if (toInsert.length > 0) {
          await db.questions.bulkPut(toInsert);
        }
        await db.chunks.update(chunk.id, {
          status: 'done',
          attempts: attempt,
          error: undefined,
          extractedCount,
          updatedAt: Date.now(),
        });
      });

      await recalculateBankStats(chunk.bankId);
      cb?.onUpdate?.();
      return;
    } catch (err) {
      lastError = err instanceof Error ? err.message : '未知错误';
      const status = (err as Error & { status?: number })?.status;
      if (attempt < MAX_RETRIES) {
        // 指数退避：2s / 4s / 8s；遇到 429 限流延长等待
        const baseDelay = Math.pow(2, attempt) * 1000;
        const delay = status === 429 ? baseDelay * 2.5 : baseDelay;
        await sleep(delay);
      }
    }
  }

  await db.chunks.update(chunk.id, {
    status: 'failed',
    error: lastError || '重试 3 次后仍失败',
    updatedAt: Date.now(),
  });
  await recalculateBankStats(chunk.bankId);
  cb?.onUpdate?.();
}

/**
 * 并发执行指定批次（默认并发数 2，受设置页 1~3 控制）
 */
async function processChunksConcurrently(
  chunks: ImportChunk[],
  cb?: ImportProgressCallback
): Promise<void> {
  const settings = await getSettings();
  const concurrency = Math.min(3, Math.max(1, settings.concurrency || 2));
  let cursor = 0;

  async function worker() {
    while (cursor < chunks.length) {
      const idx = cursor++;
      const chunk = chunks[idx];
      await runSingleChunkWithRetry(chunk, cb);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, chunks.length) }, () => worker());
  await Promise.all(workers);
}

async function saveLocalParsedItems(
  bankId: string,
  pages: ExtractedPage[],
  startOrderBase = 0
): Promise<number> {
  const { items } = parsePagesLocally(pages);
  if (items.length === 0) {
    throw new Error('本地规则未能识别到题目，请尝试切换为「AI 解析」模式导入');
  }

  const existingRows = await db.questions.where('bankId').equals(bankId).toArray();
  const existingKeys = new Set(existingRows.map((r) => r.dedupKey));

  const chunkId = `${bankId}_local_${Date.now().toString(36)}`;
  const toInsert: StoredQuestion[] = [];
  let idx = 0;

  for (const item of items) {
    const dedupKey = makeDedupKey(item);
    if (existingKeys.has(dedupKey)) continue;
    existingKeys.add(dedupKey);
    toInsert.push({
      id: item.id,
      bankId,
      chunkId,
      order: startOrderBase + idx,
      dedupKey,
      item,
    });
    idx++;
  }

  const extractedCount = countSubQuestions(toInsert.map((r) => r.item));

  await db.transaction('rw', [db.questions, db.chunks], async () => {
    await db.chunks.put({
      id: chunkId,
      bankId,
      index: Math.floor(startOrderBase / 10000),
      startPage: pages[0]?.pageNumber ?? 1,
      endPage: pages[pages.length - 1]?.pageNumber ?? 1,
      text: '',
      prevContext: '',
      status: 'done',
      attempts: 1,
      extractedCount,
      updatedAt: Date.now(),
    });
    if (toInsert.length > 0) {
      await db.questions.bulkPut(toInsert);
    }
  });

  await recalculateBankStats(bankId);
  return extractedCount;
}

/**
 * 从本地 PDF 文件创建新题库并开始提取 + 解析（支持 local 免 API 与 ai 智能解析）
 */
export async function startPdfImport(
  file: File,
  customName: string,
  cb?: ImportProgressCallback,
  parseMode: ImportParseMode = 'local'
): Promise<string> {
  if (file.size > MAX_PDF_BYTES) {
    throw new Error(`文件大小超过限制（最大 100MB）`);
  }

  const bankId = createId('bank');
  const bankName = customName.trim() || file.name.replace(/\.pdf$/i, '') || '未命名题库';

  const bank: QuestionBank = {
    id: bankId,
    name: bankName,
    fileName: file.name,
    sourceType: 'pdf',
    pageCount: 0,
    fileSize: file.size,
    status: 'extracting',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    totalItems: 0,
    totalSubQuestions: 0,
    totalChunks: 0,
    doneChunks: 0,
    failedChunks: 0,
  };

  await db.banks.put(bank);
  await db.pdfs.put({ bankId, fileName: file.name, blob: file });
  cb?.onPhase?.('正在读取 PDF 文本…');
  cb?.onUpdate?.();

  try {
    const { pageCount, pages } = await extractPdfPages(file, (cur, total) => {
      cb?.onPhase?.(`正在本地提取第 ${cur} / ${total} 页文本…`);
    });

    const totalTextLen = pages.reduce((acc, p) => acc + p.text.trim().length, 0);
    if (totalTextLen < 20) {
      throw new Error('该 PDF 似乎是纯扫描图片版，未能提取到可选中文字（当前版本暂不支持 OCR）');
    }

    if (parseMode === 'local') {
      cb?.onPhase?.('正在使用本地规则极速解析题目（免 API）…');
      await db.banks.update(bankId, { pageCount, updatedAt: Date.now() });
      await saveLocalParsedItems(bankId, pages, 0);
      cb?.onUpdate?.();
      return bankId;
    }

    const chunks = buildChunksFromPages(bankId, pages);
    await db.chunks.bulkPut(chunks);
    await db.banks.update(bankId, {
      pageCount,
      totalChunks: chunks.length,
      status: 'parsing',
      updatedAt: Date.now(),
    });
    cb?.onUpdate?.();

    // 异步开始分批调用 API（调用方可等待也可立即跳转进度页）
    await processChunksConcurrently(chunks, cb);
    return bankId;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'PDF 提取失败';
    await db.banks.update(bankId, {
      status: 'error',
      errorMessage: msg,
      updatedAt: Date.now(),
    });
    cb?.onUpdate?.();
    throw err;
  }
}

/**
 * 从本地 Word (.docx / .doc) 文件创建新题库并分批解析
 */
export async function startDocxImport(
  file: File,
  customName: string,
  cb?: ImportProgressCallback,
  parseMode: ImportParseMode = 'local'
): Promise<string> {
  const lower = file.name.toLowerCase();
  const isLegacyDoc = lower.endsWith('.doc') && !lower.endsWith('.docx');
  if (file.size > MAX_DOCX_BYTES) {
    throw new Error('Word 文件大小超过限制（最大 50MB）');
  }

  const bankId = createId('bank');
  const bankName = customName.trim() || file.name.replace(/\.(docx|doc)$/i, '') || '未命名 Word 题库';

  const bank: QuestionBank = {
    id: bankId,
    name: bankName,
    fileName: file.name,
    sourceType: 'docx',
    pageCount: 0,
    fileSize: file.size,
    status: 'extracting',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    totalItems: 0,
    totalSubQuestions: 0,
    totalChunks: 0,
    doneChunks: 0,
    failedChunks: 0,
  };

  await db.banks.put(bank);
  cb?.onPhase?.(isLegacyDoc ? '正在读取老版 Word (.doc) 内容…' : '正在读取 Word 文档内容…');
  cb?.onUpdate?.();

  try {
    const { pageCount, pages } = isLegacyDoc
      ? await extractDocPages(file)
      : await extractDocxPages(file);

    if (parseMode === 'local') {
      cb?.onPhase?.('正在使用本地规则极速解析题目（免 API）…');
      await db.banks.update(bankId, { pageCount, updatedAt: Date.now() });
      await saveLocalParsedItems(bankId, pages, 0);
      cb?.onUpdate?.();
      return bankId;
    }

    const chunks = buildChunksFromPages(bankId, pages);
    await db.chunks.bulkPut(chunks);
    await db.banks.update(bankId, {
      pageCount,
      totalChunks: chunks.length,
      status: 'parsing',
      updatedAt: Date.now(),
    });
    cb?.onUpdate?.();

    await processChunksConcurrently(chunks, cb);
    return bankId;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Word 文档提取失败';
    await db.banks.update(bankId, {
      status: 'error',
      errorMessage: msg,
      updatedAt: Date.now(),
    });
    cb?.onUpdate?.();
    throw err;
  }
}

/**
 * 将 Word (.docx / .doc) 或 PDF 文件中的题目直接追加到已有题库（自动去重）
 */
export async function appendFileToBank(
  bankId: string,
  file: File,
  cb?: ImportProgressCallback,
  parseMode: ImportParseMode = 'local'
): Promise<void> {
  const lower = file.name.toLowerCase();
  const isDocx = lower.endsWith('.docx');
  const isOldDoc = lower.endsWith('.doc') && !isDocx;
  const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';

  if (!isDocx && !isOldDoc && !isPdf) {
    throw new Error('请选择 .docx / .doc（Word）或 .pdf 文件');
  }

  const bank = await db.banks.get(bankId);
  if (!bank) {
    throw new Error('目标题库不存在');
  }

  const existingChunks = await db.chunks.where('bankId').equals(bankId).toArray();
  const nextIndex =
    existingChunks.length > 0 ? Math.max(...existingChunks.map((c) => c.index)) + 1 : 0;

  cb?.onPhase?.(isDocx || isOldDoc ? '正在读取 Word 文档内容…' : '正在读取 PDF 文本…');
  await db.banks.update(bankId, { status: 'parsing', updatedAt: Date.now() });
  cb?.onUpdate?.();

  const { pages } = isDocx
    ? await extractDocxPages(file)
    : isOldDoc
    ? await extractDocPages(file)
    : await extractPdfPages(file);

  if (parseMode === 'local') {
    cb?.onPhase?.('正在使用本地规则极速追加题目（免 API）…');
    await saveLocalParsedItems(bankId, pages, nextIndex * 10000);
    cb?.onUpdate?.();
    return;
  }

  const newChunks = buildChunksFromPages(bankId, pages, nextIndex, `append_${Date.now().toString(36)}_`);
  await db.chunks.bulkPut(newChunks);
  await db.banks.update(bankId, {
    totalChunks: existingChunks.length + newChunks.length,
    status: 'parsing',
    updatedAt: Date.now(),
  });
  cb?.onUpdate?.();

  await processChunksConcurrently(newChunks, cb);
}

/**
 * 断点续传：只重试失败或尚未完成的批次
 */
export async function retryFailedChunks(
  bankId: string,
  cb?: ImportProgressCallback
): Promise<void> {
  const chunks = await db.chunks.where('bankId').equals(bankId).toArray();
  const toRetry = chunks
    .filter((c) => c.status === 'failed' || c.status === 'pending' || c.status === 'running')
    .sort((a, b) => a.index - b.index);

  if (toRetry.length === 0) return;

  await db.banks.update(bankId, { status: 'parsing', updatedAt: Date.now() });
  cb?.onUpdate?.();
  await processChunksConcurrently(toRetry, cb);
}
