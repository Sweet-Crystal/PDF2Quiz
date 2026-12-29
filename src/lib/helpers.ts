import type { LeafQuestionType, QuestionItem } from '../types';

export function createId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function todayDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function normalizeAnswerKeys(raw: unknown, type: LeafQuestionType): string[] {
  const arr = Array.isArray(raw)
    ? raw.map((x) => String(x).trim())
    : typeof raw === 'string'
    ? raw.split(/[\s,，、;/]+/).map((x) => x.trim())
    : [];

  if (type === 'boolean') {
    for (const token of arr) {
      const t = token.toUpperCase();
      if (['A', 'T', 'TRUE', 'Y', 'YES', '对', '正确', '√', '1'].includes(t)) return ['A'];
      if (['B', 'F', 'FALSE', 'N', 'NO', '错', '错误', '×', 'X', '0'].includes(t)) return ['B'];
    }
    return [];
  }

  const keys = new Set<string>();
  for (const token of arr) {
    const cleaned = token.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length === 1) {
      keys.add(cleaned);
    } else if (cleaned.length > 1 && /^[A-Z]+$/.test(cleaned)) {
      for (const ch of cleaned) keys.add(ch);
    }
  }
  return Array.from(keys).sort();
}

export function checkAnswerCorrect(selected: string[], expected: string[]): boolean {
  if (selected.length === 0 || selected.length !== expected.length) return false;
  const s = [...selected].sort();
  const e = [...expected].sort();
  return s.every((val, i) => val === e[i]);
}

export function makeDedupKey(item: QuestionItem): string {
  const text = item.type === 'case_group' ? item.sharedStem : item.stem;
  const norm = text.replace(/\s+/g, '').replace(/[，。！？、；：“”‘’（）().,!?;:'"]/g, '').slice(0, 40);
  return `${item.sourcePage}::${item.type}::${norm}`;
}

export function typeLabel(type: LeafQuestionType | 'case_group'): string {
  switch (type) {
    case 'single':
      return '单选题';
    case 'multiple':
      return '多选题';
    case 'boolean':
      return '判断题';
    case 'case_group':
      return '案例组合题';
  }
}
