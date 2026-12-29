export type LeafQuestionType = 'single' | 'multiple' | 'boolean';
export type QuestionType = LeafQuestionType | 'case_group';

export interface QuestionOption {
  key: string; // e.g. "A", "B", "C", "D"
  text: string;
}

export interface SubQuestion {
  id: string;
  type: LeafQuestionType;
  stem: string;
  options: QuestionOption[];
  answer: string[]; // e.g. ["A"] or ["A", "C"]
  explanation: string | null;
  sourcePage: number;
  possiblyIncomplete?: boolean;
}

export interface CaseGroupQuestion {
  id: string;
  type: 'case_group';
  sharedStem: string;
  subQuestions: SubQuestion[];
  sourcePage: number;
  possiblyIncomplete?: boolean;
}

export type QuestionItem = SubQuestion | CaseGroupQuestion;

export type BankStatus = 'extracting' | 'parsing' | 'completed' | 'partial_failed' | 'error';

export interface QuestionBank {
  id: string;
  name: string;
  fileName: string;
  sourceType?: 'pdf' | 'docx';
  pageCount: number;
  fileSize: number;
  status: BankStatus;
  errorMessage?: string;
  createdAt: number;
  updatedAt: number;
  totalItems: number;
  totalSubQuestions: number; // 按小题计数
  totalChunks: number;
  doneChunks: number;
  failedChunks: number;
}

export interface PdfBlobRecord {
  bankId: string;
  fileName: string;
  blob: Blob;
}

export type ChunkStatus = 'pending' | 'running' | 'done' | 'failed';

export interface ImportChunk {
  id: string;
  bankId: string;
  index: number; // 0-based
  startPage: number;
  endPage: number;
  text: string;
  prevContext: string;
  status: ChunkStatus;
  attempts: number;
  error?: string;
  extractedCount: number;
  updatedAt: number;
}

export interface StoredQuestion {
  id: string; // matches item.id
  bankId: string;
  chunkId: string;
  order: number; // chunkIndex * 10000 + localIndex
  dedupKey: string;
  item: QuestionItem;
}

export interface AnswerRecord {
  questionId: string; // leaf question ID (standalone or subQuestion)
  bankId: string;
  parentId: string; // equals questionId for standalone, or case_group.id for subQuestion
  selected: string[];
  isCorrect: boolean;
  answeredAt: number;
  dateStr: string; // YYYY-MM-DD
}

export interface WrongEntry {
  questionId: string;
  bankId: string;
  parentId: string;
  wrongCount: number;
  addedAt: number;
  lastWrongAt: number;
}

export interface SlashedEntry {
  questionId: string;
  bankId: string;
  parentId: string;
  slashedAt: number;
}

export interface FavoriteEntry {
  questionId: string;
  bankId: string;
  parentId: string;
  createdAt: number;
}

export interface BankProgress {
  bankId: string;
  currentParentId: string;
  currentSubIndex: number;
  updatedAt: number;
}

export interface AiExplanationCache {
  questionId: string;
  explanation: string;
  model: string;
  createdAt: number;
}

export interface AppSettings {
  id: 'default';
  baseUrl: string;
  apiKey: string;
  model: string;
  concurrency: number; // 1..3
  timeoutSec: number; // default 120
  skipSlashed: boolean;
  darkMode?: boolean;
}

/** 用于搜索、错题本、已斩列表等场景的扁平小题视图 */
export interface FlattenedQuestion {
  questionId: string;
  parentId: string;
  bankId: string;
  bankName: string;
  subIndex: number; // -1 for standalone, 0..N for case_group subQuestion
  subTotal: number;
  sharedStem: string | null;
  sub: SubQuestion;
  order: number;
}

export type AppRoute =
  | { name: 'home' }
  | { name: 'wrong' }
  | { name: 'slashed' }
  | { name: 'stats' }
  | { name: 'settings' }
  | { name: 'import'; bankId?: string }
  | { name: 'bank_overview'; bankId: string }
  | {
      name: 'practice';
      bankId: string;
      mode?: 'normal' | 'wrong' | 'single_jump';
      studyMode?: 'practice' | 'recite';
      initialParentId?: string;
      initialSubIndex?: number;
      wrongOnly?: boolean;
      filterQuestionIds?: string[];
    };
