import Dexie, { type Table } from 'dexie';
import type {
  AiExplanationCache,
  AnswerRecord,
  AppSettings,
  BankProgress,
  FavoriteEntry,
  FlattenedQuestion,
  ImportChunk,
  PdfBlobRecord,
  QuestionBank,
  SlashedEntry,
  StoredQuestion,
  WrongEntry,
} from './types';

export const DEFAULT_BASE_URL =
  (import.meta.env.VITE_DEFAULT_BASE_URL || '').trim() || 'https://api.deepseek.com/v1';
export const DEFAULT_MODEL = (import.meta.env.VITE_DEFAULT_MODEL || '').trim() || 'deepseek-chat';
export const DEFAULT_API_KEY = (import.meta.env.VITE_DEFAULT_API_KEY || '').trim();

export class PdfQuizDB extends Dexie {
  banks!: Table<QuestionBank, string>;
  pdfs!: Table<PdfBlobRecord, string>;
  chunks!: Table<ImportChunk, string>;
  questions!: Table<StoredQuestion, string>;
  answers!: Table<AnswerRecord, string>;
  wrongBook!: Table<WrongEntry, string>;
  slashed!: Table<SlashedEntry, string>;
  favorites!: Table<FavoriteEntry, string>;
  progress!: Table<BankProgress, string>;
  aiCache!: Table<AiExplanationCache, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super('pdfquiz_db_v1');
    this.version(1).stores({
      banks: 'id, createdAt, updatedAt, status',
      pdfs: 'bankId',
      chunks: 'id, bankId, index, status, [bankId+index]',
      questions: 'id, bankId, chunkId, order, dedupKey, [bankId+order]',
      answers: 'questionId, bankId, parentId, isCorrect, dateStr, answeredAt',
      wrongBook: 'questionId, bankId, parentId, lastWrongAt',
      slashed: 'questionId, bankId, parentId, slashedAt',
      favorites: 'questionId, bankId, parentId, createdAt',
      progress: 'bankId, updatedAt',
      aiCache: 'questionId, createdAt',
      settings: 'id',
    });
  }
}

export const db = new PdfQuizDB();

export async function getSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('default');
  if (existing) {
    // 若用户从未手动填过 Key，且构建时通过 GitHub Secrets 注入了默认 Key，则自动兜底
    return {
      ...existing,
      baseUrl: existing.baseUrl || DEFAULT_BASE_URL,
      apiKey: existing.apiKey || DEFAULT_API_KEY,
      model: existing.model || DEFAULT_MODEL,
      concurrency: Math.min(3, Math.max(1, existing.concurrency || 2)),
      timeoutSec: existing.timeoutSec || 120,
      skipSlashed: existing.skipSlashed ?? true,
      darkMode: existing.darkMode ?? false,
    };
  }
  const initial: AppSettings = {
    id: 'default',
    baseUrl: DEFAULT_BASE_URL,
    apiKey: DEFAULT_API_KEY,
    model: DEFAULT_MODEL,
    concurrency: 2,
    timeoutSec: 120,
    skipSlashed: true,
    darkMode: false,
  };
  await db.settings.put(initial);
  return initial;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await db.settings.put({ ...settings, id: 'default' });
}

export async function recalculateBankStats(bankId: string): Promise<void> {
  const [chunks, questions] = await Promise.all([
    db.chunks.where('bankId').equals(bankId).toArray(),
    db.questions.where('bankId').equals(bankId).toArray(),
  ]);

  let totalSubQuestions = 0;
  for (const q of questions) {
    if (q.item.type === 'case_group') {
      totalSubQuestions += q.item.subQuestions.length;
    } else {
      totalSubQuestions += 1;
    }
  }

  const totalChunks = chunks.length;
  const doneChunks = chunks.filter((c) => c.status === 'done').length;
  const failedChunks = chunks.filter((c) => c.status === 'failed').length;
  const runningOrPending = chunks.filter((c) => c.status === 'pending' || c.status === 'running').length;

  let status: QuestionBank['status'] = 'parsing';
  if (totalChunks === 0) {
    status = 'extracting';
  } else if (runningOrPending > 0) {
    status = 'parsing';
  } else if (failedChunks > 0) {
    status = 'partial_failed';
  } else {
    status = 'completed';
  }

  await db.banks.update(bankId, {
    totalItems: questions.length,
    totalSubQuestions,
    totalChunks,
    doneChunks,
    failedChunks,
    status,
    updatedAt: Date.now(),
  });
}

export async function deleteBankCascade(bankId: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.banks, db.pdfs, db.chunks, db.questions, db.answers, db.wrongBook, db.slashed, db.favorites, db.progress, db.aiCache],
    async () => {
      const qs = await db.questions.where('bankId').equals(bankId).toArray();
      const leafIds: string[] = [];
      for (const q of qs) {
        if (q.item.type === 'case_group') {
          for (const sub of q.item.subQuestions) leafIds.push(sub.id);
        } else {
          leafIds.push(q.item.id);
        }
      }
      await db.banks.delete(bankId);
      await db.pdfs.delete(bankId);
      await db.chunks.where('bankId').equals(bankId).delete();
      await db.questions.where('bankId').equals(bankId).delete();
      await db.answers.where('bankId').equals(bankId).delete();
      await db.wrongBook.where('bankId').equals(bankId).delete();
      await db.slashed.where('bankId').equals(bankId).delete();
      await db.favorites.where('bankId').equals(bankId).delete();
      await db.progress.delete(bankId);
      if (leafIds.length > 0) {
        await db.aiCache.bulkDelete(leafIds);
      }
    }
  );
}

/** 重新开始：只清空作答记录和进度，保留题库、错题本（可选）、已斩、AI 解析缓存 */
export async function resetBankProgress(bankId: string): Promise<void> {
  await db.transaction('rw', [db.answers, db.progress, db.banks], async () => {
    await db.answers.where('bankId').equals(bankId).delete();
    await db.progress.delete(bankId);
    await db.banks.update(bankId, { updatedAt: Date.now() });
  });
}

export async function getAllFlattenedQuestions(bankId?: string): Promise<FlattenedQuestion[]> {
  const [banks, stored] = await Promise.all([
    db.banks.toArray(),
    bankId
      ? db.questions.where('[bankId+order]').between([bankId, Dexie.minKey], [bankId, Dexie.maxKey]).toArray()
      : db.questions.toArray(),
  ]);
  const bankMap = new Map(banks.map((b) => [b.id, b.name]));
  const result: FlattenedQuestion[] = [];

  const sorted = bankId
    ? stored
    : [...stored].sort((a, b) => a.bankId.localeCompare(b.bankId) || a.order - b.order);

  for (const row of sorted) {
    const bankName = bankMap.get(row.bankId) || '未知题库';
    const item = row.item;
    if (item.type === 'case_group') {
      const total = item.subQuestions.length;
      item.subQuestions.forEach((sub, idx) => {
        result.push({
          questionId: sub.id,
          parentId: item.id,
          bankId: row.bankId,
          bankName,
          subIndex: idx,
          subTotal: total,
          sharedStem: item.sharedStem,
          sub,
          order: row.order,
        });
      });
    } else {
      result.push({
        questionId: item.id,
        parentId: item.id,
        bankId: row.bankId,
        bankName,
        subIndex: -1,
        subTotal: 1,
        sharedStem: null,
        sub: item,
        order: row.order,
      });
    }
  }
  return result;
}
