import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileText,
} from 'lucide-react';
import type { AnswerRecord, CaseGroupQuestion } from '../types';
import { QuestionCard } from './QuestionCard';

interface CaseGroupViewProps {
  bankId: string;
  group: CaseGroupQuestion;
  subIndex: number;
  onChangeSubIndex: (idx: number) => void;
  records: Map<string, AnswerRecord>;
  slashedIds: Set<string>;
  favoriteIds?: Set<string>;
  reciteMode?: boolean;
  onAnswer: (questionId: string, selected: string[], isCorrect: boolean) => void;
  onToggleSlash: (questionId: string) => void;
  onToggleFavorite?: (questionId: string) => void;
  onOpenPdf?: (page: number) => void;
  onPrevGroup?: () => void;
  onNextGroup?: () => void;
}

export function CaseGroupView({
  bankId,
  group,
  subIndex,
  onChangeSubIndex,
  records,
  slashedIds,
  favoriteIds,
  reciteMode = false,
  onAnswer,
  onToggleSlash,
  onToggleFavorite,
  onOpenPdf,
  onPrevGroup,
  onNextGroup,
}: CaseGroupViewProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [stemHeightPct, setStemHeightPct] = useState(38); // 上半屏占可视高度百分比
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const safeIdx = Math.min(group.subQuestions.length - 1, Math.max(0, subIndex));
  const currentSub = group.subQuestions[safeIdx];
  const totalSubs = group.subQuestions.length;

  const cycleHeight = () => {
    setCollapsed(false);
    setStemHeightPct((h) => (h < 35 ? 38 : h < 50 ? 54 : 26));
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    const dy = e.changedTouches[0].clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) {
        if (safeIdx < totalSubs - 1) onChangeSubIndex(safeIdx + 1);
        else onNextGroup?.();
      } else if (dx > 0) {
        if (safeIdx > 0) onChangeSubIndex(safeIdx - 1);
        else onPrevGroup?.();
      }
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* 上半屏：固定共用题干（可折叠、可调高度、内部独立滚动） */}
      <div
        className="flex shrink-0 flex-col border-b border-paper-300 bg-paper-50 shadow-sm transition-[height] duration-200"
        style={{ height: collapsed ? 'auto' : `${stemHeightPct}%`, minHeight: collapsed ? 0 : 120 }}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-paper-200 px-4 py-2">
          <div className="flex items-center gap-2">
            <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
              共用题干
            </span>
            {group.possiblyIncomplete && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                <AlertTriangle className="h-3 w-3" />
                可能不完整
              </span>
            )}
            {onOpenPdf && (
              <button
                type="button"
                onClick={() => onOpenPdf(group.sourcePage)}
                className="inline-flex items-center gap-0.5 text-[11px] font-medium text-brand-700 underline-offset-2 hover:underline"
              >
                <FileText className="h-3 w-3" />
                第 {group.sourcePage} 页
              </button>
            )}
          </div>
          <div className="flex items-center gap-1">
            {!collapsed && (
              <button
                type="button"
                onClick={cycleHeight}
                className="rounded px-2 py-0.5 text-[11px] font-medium text-ink-500 hover:bg-paper-200"
              >
                调高 {stemHeightPct}%
              </button>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              className="inline-flex items-center gap-0.5 rounded px-2 py-0.5 text-[11px] font-medium text-ink-700 hover:bg-paper-200"
            >
              {collapsed ? (
                <>
                  展开 <ChevronDown className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  收起 <ChevronUp className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
        {!collapsed && (
          <div className="soft-scroll flex-1 overflow-y-auto px-4 py-3 text-[15px] leading-relaxed text-ink-900">
            <div className="whitespace-pre-wrap">{group.sharedStem}</div>
          </div>
        )}
      </div>

      {/* 小题切换指示条 */}
      <div className="flex shrink-0 items-center justify-between border-b border-paper-200 bg-paper-100/90 px-4 py-2">
        <span className="text-xs font-semibold text-ink-700">
          小题 {safeIdx + 1} / {totalSubs}
        </span>
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {group.subQuestions.map((sub, i) => {
            const rec = records.get(sub.id);
            const slashed = slashedIds.has(sub.id);
            const isCur = i === safeIdx;
            let pillClass = 'border-paper-300 bg-paper-50 text-ink-700';
            if (rec?.isCorrect) pillClass = 'border-emerald-500 bg-emerald-50 text-emerald-700';
            else if (rec && !rec.isCorrect) pillClass = 'border-rose-400 bg-rose-50 text-rose-600';
            else if (slashed) pillClass = 'border-brand-300 bg-brand-50 text-brand-700';
            if (isCur) pillClass += ' ring-2 ring-brand-500 ring-offset-1';
            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => onChangeSubIndex(i)}
                className={`h-6 min-w-[26px] rounded-md border px-1.5 text-xs font-semibold transition-all ${pillClass}`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={safeIdx <= 0}
            onClick={() => onChangeSubIndex(safeIdx - 1)}
            className="rounded-md border border-paper-300 bg-paper-50 p-1 text-ink-700 disabled:opacity-35"
            aria-label="上一小题"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={safeIdx >= totalSubs - 1}
            onClick={() => onChangeSubIndex(safeIdx + 1)}
            className="rounded-md border border-paper-300 bg-paper-50 p-1 text-ink-700 disabled:opacity-35"
            aria-label="下一小题"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 下半屏：当前小题（支持左右滑动切换小题） */}
      <div
        className="soft-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="mx-auto max-w-2xl pb-6">
          <QuestionCard
            bankId={bankId}
            parentId={group.id}
            question={currentSub}
            sharedStem={group.sharedStem}
            record={records.get(currentSub.id)}
            isSlashed={slashedIds.has(currentSub.id)}
            isFavorite={favoriteIds?.has(currentSub.id) ?? false}
            reciteMode={reciteMode}
            onAnswer={(selected, isCorrect) => onAnswer(currentSub.id, selected, isCorrect)}
            onToggleSlash={() => onToggleSlash(currentSub.id)}
            onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(currentSub.id) : undefined}
            onOpenPdf={onOpenPdf}
          />
          <p className="mt-4 text-center text-[11px] text-ink-400">提示：可左右滑动切换本案例小题</p>
        </div>
      </div>
    </div>
  );
}
