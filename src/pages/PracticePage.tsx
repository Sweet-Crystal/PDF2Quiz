import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Grid2X2, X } from 'lucide-react';
import { db, getSettings } from '../db';
import type { AnswerRecord, QuestionBank, QuestionItem, StoredQuestion } from '../types';
import { todayDateStr } from '../lib/helpers';
import { QuestionCard } from '../components/QuestionCard';
import { CaseGroupView } from '../components/CaseGroupView';
import { PdfViewerModal } from '../components/PdfViewerModal';

interface PracticePageProps {
  bankId: string;
  mode?: 'normal' | 'wrong' | 'single_jump';
  studyMode?: 'practice' | 'recite';
  initialParentId?: string;
  initialSubIndex?: number;
  wrongOnly?: boolean;
  filterQuestionIds?: string[];
  onBack: () => void;
  onRefreshCounts: () => void;
}

export function PracticePage({
  bankId,
  mode = 'normal',
  studyMode = 'practice',
  initialParentId,
  initialSubIndex = 0,
  wrongOnly = false,
  filterQuestionIds,
  onBack,
  onRefreshCounts,
}: PracticePageProps) {
  const [bank, setBank] = useState<QuestionBank | null>(null);
  const [items, setItems] = useState<QuestionItem[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [subIdx, setSubIdx] = useState(0);
  const [records, setRecords] = useState<Map<string, AnswerRecord>>(new Map());
  const [slashedIds, setSlashedIds] = useState<Set<string>>(new Set());
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pdfPage, setPdfPage] = useState<number | null>(null);
  const [hasPdf, setHasPdf] = useState(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const goPrevQuestion = () => {
    if (currentIdx <= 0) return;
    setCurrentIdx((i) => Math.max(0, i - 1));
    setSubIdx(0);
  };

  const goNextQuestion = () => {
    if (currentIdx >= items.length - 1) return;
    setCurrentIdx((i) => Math.min(items.length - 1, i + 1));
    setSubIdx(0);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!swipeStartRef.current) return;
    const dx = e.changedTouches[0].clientX - swipeStartRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) goNextQuestion();
      else goPrevQuestion();
    }
  };

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      const [b, pdfRec, storedRows, answerRows, slashRows, favRows, progress, settings, wrongRows] =
        await Promise.all([
          db.banks.get(bankId),
          db.pdfs.get(bankId),
          db.questions.where('bankId').equals(bankId).sortBy('order'),
          db.answers.where('bankId').equals(bankId).toArray(),
          db.slashed.where('bankId').equals(bankId).toArray(),
          db.favorites.where('bankId').equals(bankId).toArray(),
          db.progress.get(bankId),
          getSettings(),
          db.wrongBook.where('bankId').equals(bankId).toArray(),
        ]);

      if (!active) return;
      setHasPdf(Boolean(pdfRec));

      const slashSet = new Set(slashRows.map((s) => s.questionId));
      const favSet = new Set(favRows.map((f) => f.questionId));
      const wrongSet = new Set(wrongRows.map((w) => w.questionId));

      let filteredItems: QuestionItem[] = storedRows.map((r: StoredQuestion) => r.item);

      if (filterQuestionIds && filterQuestionIds.length > 0) {
        const allowSet = new Set(filterQuestionIds);
        filteredItems = filteredItems
          .map((item) => {
            if (item.type === 'case_group') {
              const subs = item.subQuestions.filter((s) => allowSet.has(s.id));
              return subs.length > 0 ? { ...item, subQuestions: subs } : null;
            }
            return allowSet.has(item.id) ? item : null;
          })
          .filter((x): x is QuestionItem => x !== null);
      } else if (wrongOnly || mode === 'wrong') {
        filteredItems = filteredItems
          .map((item) => {
            if (item.type === 'case_group') {
              const subs = item.subQuestions.filter((s) => wrongSet.has(s.id));
              return subs.length > 0 ? { ...item, subQuestions: subs } : null;
            }
            return wrongSet.has(item.id) ? item : null;
          })
          .filter((x): x is QuestionItem => x !== null);
      } else if (mode === 'normal' && settings.skipSlashed) {
        filteredItems = filteredItems
          .map((item) => {
            if (item.type === 'case_group') {
              const subs = item.subQuestions.filter((s) => !slashSet.has(s.id));
              return subs.length > 0 ? { ...item, subQuestions: subs } : null;
            }
            return !slashSet.has(item.id) ? item : null;
          })
          .filter((x): x is QuestionItem => x !== null);
      }

      const recMap = new Map<string, AnswerRecord>();
      // 重刷错题模式下，进入时允许重新作答，不预填充历史记录
      if (!(wrongOnly || mode === 'wrong')) {
        for (const a of answerRows) recMap.set(a.questionId, a);
      }

      let startIdx = 0;
      let startSub = 0;
      if (initialParentId) {
        const found = filteredItems.findIndex((it) => it.id === initialParentId);
        if (found >= 0) {
          startIdx = found;
          startSub = initialSubIndex || 0;
        }
      } else if (mode === 'normal' && progress) {
        const found = filteredItems.findIndex((it) => it.id === progress.currentParentId);
        if (found >= 0) {
          startIdx = found;
          startSub = progress.currentSubIndex || 0;
        }
      }

      setBank(b ?? null);
      setItems(filteredItems);
      setRecords(recMap);
      setSlashedIds(slashSet);
      setFavoriteIds(favSet);
      setCurrentIdx(startIdx);
      setSubIdx(startSub);
      setLoading(false);
    }

    load();
    return () => {
      active = false;
    };
  }, [bankId, mode, initialParentId, initialSubIndex, wrongOnly, filterQuestionIds]);

  const currentItem = items[currentIdx];

  // 保存断点续刷位置（仅常规模式）
  useEffect(() => {
    if (loading || mode !== 'normal' || !currentItem) return;
    db.progress.put({
      bankId,
      currentParentId: currentItem.id,
      currentSubIndex: subIdx,
      updatedAt: Date.now(),
    });
  }, [loading, mode, bankId, currentItem, subIdx]);

  const handleAnswer = async (
    parentId: string,
    questionId: string,
    selected: string[],
    isCorrect: boolean
  ) => {
    const rec: AnswerRecord = {
      questionId,
      bankId,
      parentId,
      selected,
      isCorrect,
      answeredAt: Date.now(),
      dateStr: todayDateStr(),
    };
    setRecords((prev) => {
      const next = new Map(prev);
      next.set(questionId, rec);
      return next;
    });
    await db.answers.put(rec);

    if (!isCorrect) {
      const existingWrong = await db.wrongBook.get(questionId);
      if (existingWrong) {
        await db.wrongBook.update(questionId, {
          wrongCount: existingWrong.wrongCount + 1,
          lastWrongAt: Date.now(),
        });
      } else {
        await db.wrongBook.put({
          questionId,
          bankId,
          parentId,
          wrongCount: 1,
          addedAt: Date.now(),
          lastWrongAt: Date.now(),
        });
      }
    }
    onRefreshCounts();
  };

  const handleToggleSlash = async (parentId: string, questionId: string) => {
    const currentlySlashed = slashedIds.has(questionId);
    setSlashedIds((prev) => {
      const next = new Set(prev);
      if (currentlySlashed) next.delete(questionId);
      else next.add(questionId);
      return next;
    });

    if (currentlySlashed) {
      await db.slashed.delete(questionId);
    } else {
      await db.slashed.put({
        questionId,
        bankId,
        parentId,
        slashedAt: Date.now(),
      });
    }
    onRefreshCounts();
  };

  const handleToggleFavorite = async (parentId: string, questionId: string) => {
    const currentlyFav = favoriteIds.has(questionId);
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (currentlyFav) next.delete(questionId);
      else next.add(questionId);
      return next;
    });

    if (currentlyFav) {
      await db.favorites.delete(questionId);
    } else {
      await db.favorites.put({
        questionId,
        bankId,
        parentId,
        createdAt: Date.now(),
      });
    }
  };

  const stats = useMemo(() => {
    let total = 0;
    let done = 0;
    for (const it of items) {
      if (it.type === 'case_group') {
        total += it.subQuestions.length;
        for (const s of it.subQuestions) if (records.has(s.id)) done++;
      } else {
        total += 1;
        if (records.has(it.id)) done++;
      }
    }
    return { total, done };
  }, [items, records]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-ink-500">
        正在加载题库…
      </div>
    );
  }

  if (!currentItem) {
    return (
      <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center px-6 text-center">
        <p className="text-base font-semibold text-ink-900">
          {wrongOnly || mode === 'wrong'
            ? '当前没有需要重刷的错题'
            : '本题库已全部斩完或暂无题目'}
        </p>
        <p className="mt-1.5 text-xs text-ink-500">
          {mode === 'normal'
            ? '可以在「已斩」页面恢复题目，或在「设置」中关闭“跳过已斩题目”。'
            : '返回继续刷其他题库吧！'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-5 rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white"
        >
          返回
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-paper-100">
      {/* 顶部栏 */}
      <header className="safe-top flex shrink-0 items-center justify-between gap-2 border-b border-paper-300/80 bg-paper-50 px-3 py-2.5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-ink-700 hover:bg-paper-200"
        >
          <ArrowLeft className="h-4 w-4" />
          返回
        </button>

        <div className="min-w-0 flex-1 text-center">
          <div className="truncate text-sm font-semibold text-ink-900">
            {wrongOnly || mode === 'wrong' ? `错题重刷 · ${bank?.name || ''}` : bank?.name || '刷题'}
          </div>
          <div className="text-[11px] text-ink-500">
            第 {currentIdx + 1} / {items.length} 题组 · 已答 {stats.done}/{stats.total} 小题
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="inline-flex items-center gap-1 rounded-lg border border-paper-300 bg-paper-50 px-2.5 py-1.5 text-xs font-medium text-ink-700"
        >
          <Grid2X2 className="h-3.5 w-3.5" />
          答题卡
        </button>
      </header>

      {/* 主作答区域 */}
      <main className="min-h-0 flex-1 overflow-hidden">
        {currentItem.type === 'case_group' ? (
          <CaseGroupView
            bankId={bankId}
            group={currentItem}
            subIndex={subIdx}
            onChangeSubIndex={setSubIdx}
            records={records}
            slashedIds={slashedIds}
            favoriteIds={favoriteIds}
            reciteMode={studyMode === 'recite'}
            onAnswer={(qId, sel, ok) => handleAnswer(currentItem.id, qId, sel, ok)}
            onToggleSlash={(qId) => handleToggleSlash(currentItem.id, qId)}
            onToggleFavorite={(qId) => handleToggleFavorite(currentItem.id, qId)}
            onOpenPdf={hasPdf ? (p) => setPdfPage(p) : undefined}
            onPrevGroup={goPrevQuestion}
            onNextGroup={goNextQuestion}
          />
        ) : (
          <div
            className="soft-scroll h-full overflow-y-auto px-4 py-4"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <div className="mx-auto max-w-2xl pb-8">
              <QuestionCard
                bankId={bankId}
                parentId={currentItem.id}
                question={currentItem}
                record={records.get(currentItem.id)}
                isSlashed={slashedIds.has(currentItem.id)}
                isFavorite={favoriteIds.has(currentItem.id)}
                reciteMode={studyMode === 'recite'}
                onAnswer={(sel, ok) => handleAnswer(currentItem.id, currentItem.id, sel, ok)}
                onToggleSlash={() => handleToggleSlash(currentItem.id, currentItem.id)}
                onToggleFavorite={() => handleToggleFavorite(currentItem.id, currentItem.id)}
                onOpenPdf={hasPdf ? (p) => setPdfPage(p) : undefined}
              />
              <p className="mt-5 text-center text-[11px] text-ink-400">
                提示：左右滑动可切换上一题 / 下一题，长按任意按钮可查看功能说明
              </p>
            </div>
          </div>
        )}
      </main>

      {/* 底部上一题 / 下一题导航 */}
      <footer className="safe-bottom flex shrink-0 items-center justify-between gap-3 border-t border-paper-300/80 bg-paper-50 px-4 py-2.5">
        <button
          type="button"
          disabled={currentIdx <= 0}
          onClick={() => {
            setCurrentIdx((i) => Math.max(0, i - 1));
            setSubIdx(0);
          }}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-paper-300 bg-paper-50 py-2.5 text-sm font-medium text-ink-900 disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" />
          上一题
        </button>

        <button
          type="button"
          disabled={currentIdx >= items.length - 1}
          onClick={() => {
            setCurrentIdx((i) => Math.min(items.length - 1, i + 1));
            setSubIdx(0);
          }}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
        >
          下一题
          <ChevronRight className="h-4 w-4" />
        </button>
      </footer>

      {/* 答题卡抽屉 */}
      {sheetOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40" onClick={() => setSheetOpen(false)}>
          <div
            className="safe-bottom flex max-h-[75vh] w-full max-w-2xl flex-col rounded-t-3xl bg-paper-50 p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-ink-900">答题卡</h3>
                <p className="text-xs text-ink-500">点击题号快速跳转（绿色正确 / 红色错误 / 浅蓝案例）</p>
              </div>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="rounded-full p-1.5 text-ink-500 hover:bg-paper-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="soft-scroll grid grid-cols-6 gap-2 overflow-y-auto pb-2 sm:grid-cols-8">
              {items.map((it, idx) => {
                let statusCls = 'border-paper-300 bg-white text-ink-700';
                if (it.type === 'case_group') {
                  const allDone = it.subQuestions.every((s) => records.has(s.id));
                  const anyWrong = it.subQuestions.some((s) => records.get(s.id)?.isCorrect === false);
                  if (anyWrong) statusCls = 'border-rose-400 bg-rose-50 text-rose-700';
                  else if (allDone) statusCls = 'border-emerald-500 bg-emerald-50 text-emerald-700';
                  else statusCls = 'border-amber-300 bg-amber-50 text-amber-800';
                } else {
                  const r = records.get(it.id);
                  if (r?.isCorrect) statusCls = 'border-emerald-500 bg-emerald-50 text-emerald-700';
                  else if (r && !r.isCorrect) statusCls = 'border-rose-400 bg-rose-50 text-rose-700';
                  else if (slashedIds.has(it.id)) statusCls = 'border-brand-300 bg-brand-50 text-brand-700';
                }
                if (idx === currentIdx) statusCls += ' ring-2 ring-brand-500';

                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => {
                      setCurrentIdx(idx);
                      setSubIdx(0);
                      setSheetOpen(false);
                    }}
                    className={`rounded-xl border py-2 text-xs font-semibold ${statusCls}`}
                  >
                    {idx + 1}
                    {it.type === 'case_group' ? `(${it.subQuestions.length})` : ''}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 原 PDF 核对弹窗 */}
      {pdfPage !== null && (
        <PdfViewerModal
          bankId={bankId}
          initialPage={pdfPage}
          onClose={() => setPdfPage(null)}
        />
      )}
    </div>
  );
}
