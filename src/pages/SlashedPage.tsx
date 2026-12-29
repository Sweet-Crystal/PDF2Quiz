import { useEffect, useMemo, useState } from 'react';
import { BookmarkCheck, RotateCcw } from 'lucide-react';
import { db, getAllFlattenedQuestions } from '../db';
import type { AppRoute, FlattenedQuestion, QuestionBank, SlashedEntry } from '../types';
import { typeLabel } from '../lib/helpers';

interface SlashedPageProps {
  onNavigate: (route: AppRoute) => void;
  onRefreshCounts: () => void;
}

export function SlashedPage({ onNavigate, onRefreshCounts }: SlashedPageProps) {
  const [banks, setBanks] = useState<QuestionBank[]>([]);
  const [selectedBankId, setSelectedBankId] = useState<string>('all');
  const [entries, setEntries] = useState<Array<{ entry: SlashedEntry; flat: FlattenedQuestion }>>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const [bankRows, slashRows, flats] = await Promise.all([
      db.banks.toArray(),
      db.slashed.orderBy('slashedAt').reverse().toArray(),
      getAllFlattenedQuestions(),
    ]);
    const flatMap = new Map(flats.map((f) => [f.questionId, f]));
    const joined = slashRows
      .map((entry) => {
        const flat = flatMap.get(entry.questionId);
        return flat ? { entry, flat } : null;
      })
      .filter((x): x is { entry: SlashedEntry; flat: FlattenedQuestion } => x !== null);

    setBanks(bankRows);
    setEntries(joined);
    setLoading(false);
    onRefreshCounts();
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    if (selectedBankId === 'all') return entries;
    return entries.filter((e) => e.entry.bankId === selectedBankId);
  }, [entries, selectedBankId]);

  const handleRestore = async (questionId: string) => {
    await db.slashed.delete(questionId);
    await load();
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-6 pt-4">
      <header className="safe-top">
        <h1 className="text-xl font-bold text-ink-900">已斩题目</h1>
        <p className="text-xs text-ink-500">胸有成竹的题目都在这里，随时可以恢复刷题</p>
      </header>

      {/* 题库筛选 */}
      {banks.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedBankId('all')}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              selectedBankId === 'all'
                ? 'bg-brand-500 text-white'
                : 'border border-paper-300 bg-paper-50 text-ink-700'
            }`}
          >
            全部 ({entries.length})
          </button>
          {banks.map((b) => {
            const count = entries.filter((e) => e.entry.bankId === b.id).length;
            if (count === 0) return null;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBankId(b.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  selectedBankId === b.id
                    ? 'bg-brand-500 text-white'
                    : 'border border-paper-300 bg-paper-50 text-ink-700'
                }`}
              >
                {b.name} ({count})
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <p className="py-10 text-center text-sm text-ink-500">加载中…</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-paper-300 bg-paper-50 px-6 py-12 text-center">
          <BookmarkCheck className="mx-auto mb-2 h-8 w-8 text-ink-400" />
          <p className="text-sm font-semibold text-ink-900">还没有斩掉的题目</p>
          <p className="mt-1 text-xs text-ink-500">
            刷题时点击右上角「斩题」，觉得彻底掌握的题目就会收纳到这里。
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <article
              key={item.entry.questionId}
              className="rounded-2xl border border-paper-200 bg-paper-50 p-4 shadow-card"
            >
              <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-ink-500">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-semibold text-brand-700">{item.flat.bankName}</span>
                  <span>·</span>
                  <span>{typeLabel(item.flat.sub.type)}</span>
                  <span>· P{item.flat.sub.sourcePage}</span>
                </div>
                <span className="shrink-0 rounded-full bg-brand-100 px-2 py-0.5 font-semibold text-brand-700">
                  已斩
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  onNavigate({
                    name: 'practice',
                    bankId: item.entry.bankId,
                    mode: 'single_jump',
                    initialParentId: item.entry.parentId,
                    initialSubIndex: item.flat.subIndex >= 0 ? item.flat.subIndex : 0,
                  })
                }
                className="w-full text-left"
              >
                <p className="line-clamp-3 text-sm font-medium leading-relaxed text-ink-900">
                  {item.flat.sub.stem}
                </p>
                <p className="mt-1.5 text-xs text-ink-500">
                  答案：<strong className="text-brand-700">{item.flat.sub.answer.join('、')}</strong>
                </p>
              </button>

              <div className="mt-3 flex items-center justify-end border-t border-paper-200 pt-2.5">
                <button
                  type="button"
                  onClick={() => handleRestore(item.entry.questionId)}
                  className="inline-flex items-center gap-1 rounded-lg border border-paper-300 bg-paper-50 px-2.5 py-1 text-xs font-medium text-ink-700 hover:bg-brand-50 hover:text-brand-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  取消斩题（恢复刷题）
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
