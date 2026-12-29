import { useEffect, useMemo, useState } from 'react';
import { BookmarkCheck, CircleAlert, Play, Trash2 } from 'lucide-react';
import { db, getAllFlattenedQuestions } from '../db';
import type { AppRoute, FlattenedQuestion, QuestionBank, WrongEntry } from '../types';
import { typeLabel } from '../lib/helpers';

interface WrongBookPageProps {
  onNavigate: (route: AppRoute) => void;
  onRefreshCounts: () => void;
}

export function WrongBookPage({ onNavigate, onRefreshCounts }: WrongBookPageProps) {
  const [banks, setBanks] = useState<QuestionBank[]>([]);
  const [selectedBankId, setSelectedBankId] = useState<string>('all');
  const [entries, setEntries] = useState<
    Array<{ entry: WrongEntry; flat: FlattenedQuestion; isSlashed: boolean }>
  >([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const [bankRows, wrongRows, flats, slashRows] = await Promise.all([
      db.banks.toArray(),
      db.wrongBook.orderBy('lastWrongAt').reverse().toArray(),
      getAllFlattenedQuestions(),
      db.slashed.toArray(),
    ]);
    const flatMap = new Map(flats.map((f) => [f.questionId, f]));
    const slashSet = new Set(slashRows.map((s) => s.questionId));
    const joined = wrongRows
      .map((entry) => {
        const flat = flatMap.get(entry.questionId);
        return flat ? { entry, flat, isSlashed: slashSet.has(entry.questionId) } : null;
      })
      .filter((x): x is { entry: WrongEntry; flat: FlattenedQuestion; isSlashed: boolean } => x !== null);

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

  const handleRemove = async (questionId: string) => {
    await db.wrongBook.delete(questionId);
    await load();
  };

  const handleSlash = async (item: { entry: WrongEntry; flat: FlattenedQuestion; isSlashed: boolean }) => {
    if (item.isSlashed) {
      await db.slashed.delete(item.entry.questionId);
    } else {
      await db.slashed.put({
        questionId: item.entry.questionId,
        bankId: item.entry.bankId,
        parentId: item.entry.parentId,
        slashedAt: Date.now(),
      });
    }
    await load();
  };

  const targetRetryBankId =
    selectedBankId !== 'all' ? selectedBankId : filtered[0]?.entry.bankId || null;

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-6 pt-4">
      <header className="safe-top flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-ink-900">错题本</h1>
          <p className="text-xs text-ink-500">做错自动收集，手动移出，防止猜对遗漏</p>
        </div>
        {targetRetryBankId && filtered.length > 0 && (
          <button
            type="button"
            onClick={() =>
              onNavigate({
                name: 'practice',
                bankId: targetRetryBankId,
                mode: 'wrong',
                wrongOnly: true,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-rose-600"
          >
            <Play className="h-3.5 w-3.5" />
            重刷错题
          </button>
        )}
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
          <CircleAlert className="mx-auto mb-2 h-8 w-8 text-ink-400" />
          <p className="text-sm font-semibold text-ink-900">错题本是空的</p>
          <p className="mt-1 text-xs text-ink-500">真棒！做错的题目会自动出现在这里。</p>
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
                <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-700">
                  错 {item.entry.wrongCount} 次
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
                  正确答案：<strong className="text-brand-700">{item.flat.sub.answer.join('、')}</strong>
                </p>
              </button>

              <div className="mt-3 flex items-center justify-end gap-2 border-t border-paper-200 pt-2.5">
                <button
                  type="button"
                  onClick={() => handleSlash(item)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                    item.isSlashed
                      ? 'border-brand-500 bg-brand-500 text-white'
                      : 'border-paper-300 bg-paper-50 text-ink-700'
                  }`}
                >
                  <BookmarkCheck className="h-3.5 w-3.5" />
                  {item.isSlashed ? '已斩' : '斩题'}
                </button>
                <button
                  type="button"
                  onClick={() => handleRemove(item.entry.questionId)}
                  className="inline-flex items-center gap-1 rounded-lg border border-paper-300 bg-paper-50 px-2.5 py-1 text-xs font-medium text-ink-700 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  移出错题本
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
