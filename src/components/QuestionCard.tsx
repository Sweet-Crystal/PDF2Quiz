import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  FileText,
  Loader2,
  Sparkles,
  Star,
  XCircle,
} from 'lucide-react';
import type { AnswerRecord, SubQuestion } from '../types';
import { db, getSettings } from '../db';
import { generateAiExplanation } from '../lib/llm';
import { checkAnswerCorrect, typeLabel } from '../lib/helpers';

interface QuestionCardProps {
  bankId: string;
  parentId: string;
  question: SubQuestion;
  sharedStem?: string | null;
  record?: AnswerRecord;
  isSlashed: boolean;
  isFavorite?: boolean;
  reciteMode?: boolean;
  onAnswer: (selected: string[], isCorrect: boolean) => void;
  onToggleSlash: () => void;
  onToggleFavorite?: () => void;
  onOpenPdf?: (page: number) => void;
}

export function QuestionCard({
  bankId,
  parentId,
  question,
  sharedStem,
  record,
  isSlashed,
  isFavorite = false,
  reciteMode = false,
  onAnswer,
  onToggleSlash,
  onToggleFavorite,
  onOpenPdf,
}: QuestionCardProps) {
  const [draftSelected, setDraftSelected] = useState<string[]>([]);
  const [aiExplain, setAiExplain] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const submitted = Boolean(record) || reciteMode;
  const selected = record ? record.selected : reciteMode ? question.answer : draftSelected;
  const isMultiple = question.type === 'multiple';

  // 切换题目时清空草稿并加载本地缓存的 AI 解析
  useEffect(() => {
    setDraftSelected([]);
    setAiError(null);
    let active = true;
    db.aiCache.get(question.id).then((cached) => {
      if (active) setAiExplain(cached?.explanation ?? null);
    });
    return () => {
      active = false;
    };
  }, [question.id]);

  const handleOptionClick = (key: string) => {
    if (submitted) return;
    if (isMultiple) {
      setDraftSelected((prev) =>
        prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key].sort()
      );
    } else {
      const next = [key];
      const ok = checkAnswerCorrect(next, question.answer);
      onAnswer(next, ok);
    }
  };

  const handleSubmitMultiple = () => {
    if (submitted || draftSelected.length === 0) return;
    const ok = checkAnswerCorrect(draftSelected, question.answer);
    onAnswer(draftSelected, ok);
  };

  const handleGenerateAi = async () => {
    if (aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const settings = await getSettings();
      const text = await generateAiExplanation(settings, {
        sharedStem,
        question,
      });
      await db.aiCache.put({
        questionId: question.id,
        explanation: text,
        model: settings.model,
        createdAt: Date.now(),
      });
      setAiExplain(text);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : '生成解析失败');
    } finally {
      setAiLoading(false);
    }
  };

  const optionStyle = (key: string) => {
    const isChosen = selected.includes(key);
    const isRight = question.answer.includes(key);

    if (!submitted) {
      return isChosen
        ? 'border-brand-500 bg-brand-50 text-ink-900'
        : 'border-paper-300 bg-paper-50 text-ink-900 active:bg-paper-200/70';
    }
    if (isRight) {
      return 'border-emerald-600 bg-emerald-50 text-emerald-950';
    }
    if (isChosen && !isRight) {
      return 'border-rose-500 bg-rose-50 text-rose-950';
    }
    return 'border-paper-200 bg-paper-50/70 text-ink-500';
  };

  const badgeStyle = (key: string) => {
    const isChosen = selected.includes(key);
    const isRight = question.answer.includes(key);
    if (!submitted) {
      return isChosen
        ? 'bg-brand-500 text-white border-brand-500'
        : 'bg-white text-ink-700 border-paper-300';
    }
    if (isRight) return 'bg-emerald-600 text-white border-emerald-600';
    if (isChosen && !isRight) return 'bg-rose-500 text-white border-rose-500';
    return 'bg-paper-100 text-ink-400 border-paper-200';
  };

  return (
    <div className="space-y-4">
      {/* 顶部标签与操作 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="rounded-md bg-brand-100 px-2 py-0.5 text-xs font-semibold text-brand-700">
            {typeLabel(question.type)}
          </span>
          {question.possiblyIncomplete && (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
              <AlertTriangle className="h-3 w-3" />
              可能跨页不完整
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {onToggleFavorite && (
            <button
              type="button"
              onClick={onToggleFavorite}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                isFavorite
                  ? 'border-amber-400 bg-amber-50 text-amber-700'
                  : 'border-paper-300 bg-paper-50 text-ink-700 active:bg-paper-200'
              }`}
              data-tip={isFavorite ? '取消收藏本题' : '收藏本题，方便之后在分类中查看'}
              title={isFavorite ? '取消收藏' : '收藏'}
            >
              <Star className={`h-3.5 w-3.5 ${isFavorite ? 'fill-amber-400 text-amber-500' : ''}`} />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleSlash}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
              isSlashed
                ? 'border-brand-500 bg-brand-500 text-white'
                : 'border-paper-300 bg-paper-50 text-ink-700 active:bg-paper-200'
            }`}
            data-tip={isSlashed ? '取消斩题，恢复到正常刷题列表' : '标记为已掌握（斩题），常规刷题可自动跳过'}
          >
            <BookmarkCheck className="h-3.5 w-3.5" />
            {isSlashed ? '已斩' : '斩题'}
          </button>

          {onOpenPdf && (
            <button
              type="button"
              onClick={() => onOpenPdf(question.sourcePage)}
              className="inline-flex items-center gap-1 rounded-lg border border-paper-300 bg-paper-50 px-2.5 py-1 text-xs font-medium text-ink-700 active:bg-paper-200"
            >
              <FileText className="h-3.5 w-3.5 text-brand-600" />
              查看原 PDF（第 {question.sourcePage} 页）
            </button>
          )}
        </div>
      </div>

      {/* 题干 */}
      <div className="whitespace-pre-wrap text-[16px] font-medium leading-relaxed text-ink-900">
        {question.stem}
      </div>

      {/* 选项列表 */}
      <div className="space-y-2.5">
        {question.options.map((opt) => {
          const isChosen = selected.includes(opt.key);
          const isRight = question.answer.includes(opt.key);
          return (
            <button
              key={opt.key}
              type="button"
              disabled={submitted}
              onClick={() => handleOptionClick(opt.key)}
              className={`flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-all ${optionStyle(
                opt.key
              )}`}
            >
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${badgeStyle(
                  opt.key
                )}`}
              >
                {opt.key}
              </span>
              <span className="flex-1 whitespace-pre-wrap text-[15px] leading-relaxed">
                {opt.text}
              </span>
              {submitted && isRight && (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              )}
              {submitted && isChosen && !isRight && (
                <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />
              )}
            </button>
          );
        })}
      </div>

      {/* 多选提交按钮 */}
      {isMultiple && !submitted && (
        <button
          type="button"
          disabled={draftSelected.length === 0}
          onClick={handleSubmitMultiple}
          className="w-full rounded-xl bg-brand-500 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-600 disabled:bg-paper-300 disabled:text-ink-500"
        >
          确认提交（已选 {draftSelected.length > 0 ? draftSelected.join('、') : '0'} 项）
        </button>
      )}

      {/* 判题结果与解析区域 */}
      {submitted && (
        <div className="space-y-3 rounded-xl border border-paper-300 bg-paper-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              {reciteMode && !record ? (
                <span className="text-brand-700">背题模式（已直接展示答案）</span>
              ) : record!.isCorrect ? (
                <>
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  <span className="text-emerald-700">回答正确</span>
                </>
              ) : (
                <>
                  <XCircle className="h-5 w-5 text-rose-500" />
                  <span className="text-rose-600">回答错误（已自动加入错题本）</span>
                </>
              )}
            </div>
            <div className="text-xs text-ink-500">
              正确答案：<span className="font-bold text-brand-700">{question.answer.join('、')}</span>
              {record && !record.isCorrect && (
                <span className="ml-2">
                  你的选择：<span className="font-semibold text-rose-600">{record.selected.join('、')}</span>
                </span>
              )}
            </div>
          </div>

          {/* 原 PDF 解析 */}
          {question.explanation && (
            <div className="border-t border-paper-200 pt-3">
              <div className="mb-1 text-xs font-semibold text-ink-500">原题解析</div>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-700">
                {question.explanation}
              </p>
            </div>
          )}

          {/* AI 解析展示 / 生成按钮 */}
          <div className="border-t border-paper-200 pt-3">
            {aiExplain ? (
              <div>
                <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-brand-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  AI 解析（已缓存到本地）
                </div>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-700">
                  {aiExplain}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleGenerateAi}
                  disabled={aiLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 ring-1 ring-brand-200 transition-colors hover:bg-brand-100 disabled:opacity-60"
                >
                  {aiLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {aiLoading ? 'AI 正在思考解析…' : 'AI 生成解析'}
                </button>
                {aiError && <p className="text-xs text-rose-600">{aiError}</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
