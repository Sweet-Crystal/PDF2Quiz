import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  Play,
  RefreshCw,
} from 'lucide-react';
import { db } from '../db';
import type { AppRoute, ImportChunk, QuestionBank } from '../types';
import { retryFailedChunks } from '../lib/importer';
import { ProgressBar } from '../components/ProgressBar';

interface ImportPageProps {
  bankId?: string;
  onNavigate: (route: AppRoute) => void;
}

export function ImportPage({ bankId, onNavigate }: ImportPageProps) {
  const [bank, setBank] = useState<QuestionBank | null>(null);
  const [chunks, setChunks] = useState<ImportChunk[]>([]);
  const [retrying, setRetrying] = useState(false);

  const load = async () => {
    if (!bankId) return;
    const [b, cs] = await Promise.all([
      db.banks.get(bankId),
      db.chunks.where('bankId').equals(bankId).sortBy('index'),
    ]);
    setBank(b ?? null);
    setChunks(cs);
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bankId]);

  const handleRetryFailed = async () => {
    if (!bankId || retrying) return;
    setRetrying(true);
    try {
      await retryFailedChunks(bankId, { onUpdate: load });
    } finally {
      setRetrying(false);
      await load();
    }
  };

  if (!bank) {
    return (
      <div className="mx-auto max-w-3xl p-4">
        <button
          type="button"
          onClick={() => onNavigate({ name: 'home' })}
          className="mb-4 inline-flex items-center gap-1 text-sm text-ink-700"
        >
          <ArrowLeft className="h-4 w-4" /> 返回题库
        </button>
        <p className="text-sm text-ink-500">正在读取导入任务…</p>
      </div>
    );
  }

  const doneCount = chunks.filter((c) => c.status === 'done').length;
  const failedCount = chunks.filter((c) => c.status === 'failed').length;
  const runningCount = chunks.filter((c) => c.status === 'running').length;
  const pct = chunks.length > 0 ? Math.round((doneCount / chunks.length) * 100) : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-8 pt-4">
      <header className="safe-top flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onNavigate({ name: 'home' })}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-ink-700 hover:bg-paper-200"
        >
          <ArrowLeft className="h-4 w-4" />
          返回
        </button>
        <span className="truncate text-sm font-semibold text-ink-900">{bank.name}</span>
        <div className="w-12" />
      </header>

      {/* 总进度卡片 */}
      <section className="space-y-3 rounded-2xl border border-paper-200 bg-paper-50 p-4 shadow-card">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-ink-900">
              {bank.status === 'extracting'
                ? '正在本地提取 PDF 文本…'
                : bank.status === 'parsing'
                ? `正在解析第 ${Math.min(chunks.length, doneCount + runningCount)} / ${chunks.length} 批`
                : bank.status === 'completed'
                ? '全部批次解析完成！'
                : bank.status === 'partial_failed'
                ? `解析完成，有 ${failedCount} 批失败待重试`
                : '导入出错'}
            </h2>
            <p className="mt-0.5 text-xs text-ink-500">
              已提取 <strong className="text-brand-700">{bank.totalSubQuestions}</strong> 道小题（共{' '}
              {bank.pageCount} 页，分 {chunks.length} 批处理）
            </p>
          </div>
          <span className="text-xl font-bold text-brand-600">{pct}%</span>
        </div>

        <ProgressBar
          value={pct}
          barClassName={failedCount > 0 && bank.status === 'partial_failed' ? 'bg-amber-500' : 'bg-brand-500'}
          heightClass="h-2.5"
        />

        {bank.status === 'error' && bank.errorMessage && (
          <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{bank.errorMessage}</div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          {bank.totalSubQuestions > 0 && (
            <button
              type="button"
              onClick={() => onNavigate({ name: 'practice', bankId: bank.id, mode: 'normal' })}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-600"
            >
              <Play className="h-4 w-4" />
              先刷已提取的 {bank.totalSubQuestions} 题
            </button>
          )}
          {failedCount > 0 && (
            <button
              type="button"
              disabled={retrying}
              onClick={handleRetryFailed}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-800 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} />
              重试失败批次（{failedCount}）
            </button>
          )}
        </div>
      </section>

      {/* 批次明细列表 */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-ink-500">批次解析明细</h3>
        {chunks.map((chunk) => (
          <div
            key={chunk.id}
            className="flex items-start justify-between gap-3 rounded-xl border border-paper-200 bg-paper-50 px-3.5 py-2.5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-sm font-medium text-ink-900">
                <span>批次 #{chunk.index + 1}</span>
                <span className="rounded bg-paper-200 px-1.5 py-0.5 text-[11px] text-ink-700">
                  第 {chunk.startPage}–{chunk.endPage} 页
                </span>
                {chunk.attempts > 1 && (
                  <span className="text-[11px] text-ink-400">第 {chunk.attempts} 次尝试</span>
                )}
              </div>
              {chunk.status === 'done' && (
                <p className="mt-0.5 text-xs text-brand-700">已提取 {chunk.extractedCount} 道小题</p>
              )}
              {chunk.status === 'failed' && chunk.error && (
                <p className="mt-0.5 text-xs text-rose-600">{chunk.error}</p>
              )}
            </div>

            <div className="shrink-0 pt-0.5">
              {chunk.status === 'done' && <CheckCircle2 className="h-5 w-5 text-emerald-600" />}
              {chunk.status === 'running' && (
                <Loader2 className="h-5 w-5 animate-spin text-brand-500" />
              )}
              {chunk.status === 'failed' && <AlertCircle className="h-5 w-5 text-rose-500" />}
              {chunk.status === 'pending' && <Clock className="h-5 w-5 text-ink-400" />}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
