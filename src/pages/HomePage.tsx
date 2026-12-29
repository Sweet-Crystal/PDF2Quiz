import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FilePlus2,
  FileUp,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  db,
  deleteBankCascade,
  getAllFlattenedQuestions,
  resetBankProgress,
} from '../db';
import type { AppRoute, FlattenedQuestion, QuestionBank } from '../types';
import { formatBytes, typeLabel } from '../lib/helpers';
import {
  appendFileToBank,
  startDocxImport,
  startPdfImport,
  type ImportParseMode,
} from '../lib/importer';
import { ProgressBar } from '../components/ProgressBar';

interface HomePageProps {
  onNavigate: (route: AppRoute) => void;
  onRefreshCounts: () => void;
}

interface BankMetrics {
  answeredCount: number;
  correctCount: number;
  slashedCount: number;
}

export function HomePage({ onNavigate, onRefreshCounts }: HomePageProps) {
  const [banks, setBanks] = useState<QuestionBank[]>([]);
  const [metricsMap, setMetricsMap] = useState<Map<string, BankMetrics>>(new Map());
  const [searchQuery, setSearchQuery] = useState('');
  const [allFlat, setAllFlat] = useState<FlattenedQuestion[]>([]);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [parseMode, setParseMode] = useState<ImportParseMode>('local');
  const [appendTargetId, setAppendTargetId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const appendInputRef = useRef<HTMLInputElement | null>(null);

  const loadData = async () => {
    const [bankRows, answersRows, slashedRows] = await Promise.all([
      db.banks.orderBy('createdAt').reverse().toArray(),
      db.answers.toArray(),
      db.slashed.toArray(),
    ]);
    setBanks(bankRows);

    const map = new Map<string, BankMetrics>();
    for (const b of bankRows) {
      map.set(b.id, { answeredCount: 0, correctCount: 0, slashedCount: 0 });
    }
    for (const a of answersRows) {
      const m = map.get(a.bankId);
      if (m) {
        m.answeredCount++;
        if (a.isCorrect) m.correctCount++;
      }
    }
    for (const s of slashedRows) {
      const m = map.get(s.bankId);
      if (m) m.slashedCount++;
    }
    setMetricsMap(map);
    onRefreshCounts();
  };

  useEffect(() => {
    loadData();
    const timer = window.setInterval(loadData, 4000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 当用户输入搜索词时懒加载扁平题目索引
  useEffect(() => {
    if (!searchQuery.trim()) return;
    getAllFlattenedQuestions().then(setAllFlat);
  }, [searchQuery]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allFlat
      .filter((item) => {
        if (item.sub.stem.toLowerCase().includes(q)) return true;
        if (item.sharedStem && item.sharedStem.toLowerCase().includes(q)) return true;
        if (item.sub.options.some((o) => o.text.toLowerCase().includes(q))) return true;
        return false;
      })
      .slice(0, 40);
  }, [searchQuery, allFlat]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
    const isDocx = lower.endsWith('.docx');
    const isOldDoc = lower.endsWith('.doc') && !isDocx;

    if (!isPdf && !isDocx && !isOldDoc) {
      setImportError('请选择 .pdf、.docx 或 .doc（Word）文件');
      return;
    }

    setImportError(null);
    setImporting(true);
    try {
      // 启动后台导入并立即跳转到导入进度页
      const baseName = file.name.replace(/\.(pdf|docx|doc)$/i, '');
      const promise =
        isDocx || isOldDoc
          ? startDocxImport(file, baseName, undefined, parseMode)
          : startPdfImport(file, baseName, undefined, parseMode);
      // 稍等一下让 bank 记录落盘
      await new Promise((r) => setTimeout(r, 120));
      const latest = await db.banks.orderBy('createdAt').reverse().first();
      if (latest) {
        onNavigate({ name: 'import', bankId: latest.id });
      }
      promise.catch(() => {
        // 错误已记录到 bank.status 与 chunks 中，可在导入页看到
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '导入启动失败');
    } finally {
      setImporting(false);
    }
  };

  const handleAppendSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetId = appendTargetId;
    setAppendTargetId(null);
    if (!file || !targetId) return;

    const lower = file.name.toLowerCase();
    if (
      !lower.endsWith('.docx') &&
      !lower.endsWith('.doc') &&
      !lower.endsWith('.pdf') &&
      file.type !== 'application/pdf'
    ) {
      setImportError('请选择 .docx / .doc（Word）或 .pdf 文件');
      return;
    }

    setImportError(null);
    const promise = appendFileToBank(targetId, file, undefined, parseMode);
    onNavigate({ name: 'import', bankId: targetId });
    promise.catch((err) => {
      setImportError(err instanceof Error ? err.message : '追加导入失败');
    });
  };

  const handleDelete = async (bank: QuestionBank) => {
    if (!window.confirm(`确定删除题库「${bank.name}」吗？原始 PDF、作答记录、错题和缓存解析也会一并删除。`)) {
      return;
    }
    await deleteBankCascade(bank.id);
    await loadData();
  };

  const handleRestart = async (bank: QuestionBank) => {
    if (!window.confirm(`确定重新开始「${bank.name}」吗？将清空本题库的作答记录与当前进度，保留题目和 AI 解析缓存。`)) {
      return;
    }
    await resetBankProgress(bank.id);
    onNavigate({ name: 'practice', bankId: bank.id, mode: 'normal' });
  };

  const renderStatusBadge = (bank: QuestionBank) => {
    switch (bank.status) {
      case 'extracting':
        return (
          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-700">
            提取文本中
          </span>
        );
      case 'parsing':
        return (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
            解析中 {bank.doneChunks}/{bank.totalChunks}
          </span>
        );
      case 'partial_failed':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">
            <AlertCircle className="h-3 w-3" />
            {bank.failedChunks} 批待重试
          </span>
        );
      case 'error':
        return (
          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">
            导入失败
          </span>
        );
      default:
        return (
          <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-medium text-brand-700">
            已完成
          </span>
        );
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-6 pt-4">
      {/* 顶部标题 + 导入按钮 */}
      <header className="safe-top flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-ink-900">PDFQuiz 题库</h1>
          <p className="text-xs text-ink-500">支持导入 PDF / Word (.docx / .doc)，离线随时刷题</p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.doc,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="hidden"
          onChange={handleFileSelected}
        />
        <input
          ref={appendInputRef}
          type="file"
          accept=".docx,.doc,.pdf,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="hidden"
          onChange={handleAppendSelected}
        />
        <button
          type="button"
          disabled={importing}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-600 active:scale-[0.98] disabled:opacity-60"
        >
          <FileUp className="h-4 w-4" />
          导入 PDF/Word
        </button>
      </header>

      {importError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          {importError}
        </div>
      )}

      {/* 导入解析模式切换（默认本地免 API，规整题库秒导入） */}
      <div className="flex items-center justify-between rounded-xl border border-paper-200 bg-paper-50 px-3 py-2">
        <span className="text-xs font-medium text-ink-700">导入模式</span>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setParseMode('local')}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              parseMode === 'local'
                ? 'bg-brand-500 text-white shadow-sm'
                : 'bg-paper-100 text-ink-700 hover:bg-paper-200'
            }`}
          >
            本地免 API（推荐）
          </button>
          <button
            type="button"
            onClick={() => setParseMode('ai')}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              parseMode === 'ai'
                ? 'bg-brand-500 text-white shadow-sm'
                : 'bg-paper-100 text-ink-700 hover:bg-paper-200'
            }`}
          >
            AI 解析
          </button>
        </div>
      </div>

      {/* 全局题目搜索框 */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="搜索全部题库中的题干或选项关键词…"
          className="w-full rounded-xl border border-paper-300 bg-paper-50 py-2.5 pl-10 pr-9 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-ink-400 hover:bg-paper-200"
            aria-label="清空搜索"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* 搜索结果列表 */}
      {searchQuery.trim() ? (
        <section className="space-y-2.5">
          <div className="text-xs font-medium text-ink-500">
            找到 {searchResults.length} 条匹配题目{searchResults.length === 40 ? '（仅显示前 40 条）' : ''}
          </div>
          {searchResults.length === 0 ? (
            <div className="rounded-2xl border border-paper-200 bg-paper-50 p-8 text-center text-sm text-ink-500">
              没有找到包含「{searchQuery}」的题目
            </div>
          ) : (
            searchResults.map((item) => (
              <button
                key={item.questionId}
                type="button"
                onClick={() =>
                  onNavigate({
                    name: 'practice',
                    bankId: item.bankId,
                    mode: 'single_jump',
                    initialParentId: item.parentId,
                    initialSubIndex: item.subIndex >= 0 ? item.subIndex : 0,
                  })
                }
                className="w-full rounded-2xl border border-paper-200 bg-paper-50 p-3.5 text-left shadow-card transition-colors active:bg-paper-100"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-ink-500">
                  <span className="truncate font-medium text-brand-700">{item.bankName}</span>
                  <span className="shrink-0 rounded bg-paper-200 px-1.5 py-0.5">
                    {typeLabel(item.sub.type)} · P{item.sub.sourcePage}
                  </span>
                </div>
                <p className="line-clamp-2 text-sm font-medium text-ink-900">{item.sub.stem}</p>
              </button>
            ))
          )}
        </section>
      ) : (
        /* 题库卡片列表 */
        <section className="space-y-3">
          {banks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-paper-300 bg-paper-50 px-6 py-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
                <BookOpen className="h-6 w-6" />
              </div>
              <h2 className="text-base font-semibold text-ink-900">还没有导入任何题库</h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-500">
                点击右上角「导入 PDF/Word」，选择电子版 PDF 或 Word（.docx）文档，<br />
                系统会分批调用 DeepSeek 自动解析为可离线刷的题库。
              </p>
            </div>
          ) : (
            banks.map((bank) => {
              const m = metricsMap.get(bank.id) || {
                answeredCount: 0,
                correctCount: 0,
                slashedCount: 0,
              };
              const pct =
                bank.totalSubQuestions > 0
                  ? Math.round((m.answeredCount / bank.totalSubQuestions) * 100)
                  : 0;
              const acc =
                m.answeredCount > 0 ? Math.round((m.correctCount / m.answeredCount) * 100) : null;

              return (
                <article
                  key={bank.id}
                  className="rounded-2xl border border-paper-200 bg-paper-50 p-4 shadow-card"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h3 className="truncate text-base font-semibold text-ink-900">{bank.name}</h3>
                        {bank.sourceType === 'docx' && (
                          <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                            Word
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-ink-500">
                        {bank.pageCount > 0
                          ? `${bank.pageCount} ${bank.sourceType === 'docx' ? '段' : '页'} · `
                          : ''}
                        {formatBytes(bank.fileSize)} · 共 {bank.totalSubQuestions} 题
                        {m.slashedCount > 0 ? ` · 已斩 ${m.slashedCount}` : ''}
                      </p>
                    </div>
                    {renderStatusBadge(bank)}
                  </div>

                  {bank.status === 'error' && bank.errorMessage && (
                    <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">
                      {bank.errorMessage}
                    </p>
                  )}

                  {/* 刷题进度条 */}
                  {bank.totalSubQuestions > 0 && (
                    <div className="mt-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-ink-500">
                        <span>
                          已刷 <strong className="text-ink-900">{m.answeredCount}</strong> /{' '}
                          {bank.totalSubQuestions}
                        </span>
                        <span>
                          {pct}%{acc !== null ? ` · 正确率 ${acc}%` : ''}
                        </span>
                      </div>
                      <ProgressBar value={pct} heightClass="h-1.5" />
                    </div>
                  )}

                  {/* 操作按钮栏 */}
                  <div className="mt-3.5 flex flex-wrap items-center gap-2">
                    {bank.totalSubQuestions > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate({ name: 'bank_overview', bankId: bank.id })
                        }
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-600"
                      >
                        <Play className="h-3.5 w-3.5" />
                        {m.answeredCount > 0 ? '进入题库' : '开始刷题'}
                      </button>
                    )}

                    {(bank.status === 'parsing' ||
                      bank.status === 'partial_failed' ||
                      bank.status === 'extracting') && (
                      <button
                        type="button"
                        onClick={() => onNavigate({ name: 'import', bankId: bank.id })}
                        className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {bank.status === 'partial_failed' ? '重试失败批次' : '查看进度'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setAppendTargetId(bank.id);
                        appendInputRef.current?.click();
                      }}
                      className="rounded-xl border border-paper-300 bg-paper-50 p-2 text-ink-500 hover:bg-brand-50 hover:text-brand-700"
                      data-tip="追加 Word 或 PDF 题目到此题库（自动去重）"
                      title="追加 Word/PDF 题目到此题库"
                    >
                      <FilePlus2 className="h-4 w-4" />
                    </button>

                    {bank.totalSubQuestions > 0 && (
                      <button
                        type="button"
                        onClick={() => handleRestart(bank)}
                        className="rounded-xl border border-paper-300 bg-paper-50 p-2 text-ink-500 hover:bg-paper-200 hover:text-ink-900"
                        data-tip="清空本题库作答记录并重新开始"
                        title="重新开始"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDelete(bank)}
                      className="rounded-xl border border-paper-300 bg-paper-50 p-2 text-ink-500 hover:bg-rose-50 hover:text-rose-600"
                      data-tip="永久删除该题库及其作答记录"
                      title="删除题库"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </section>
      )}
    </div>
  );
}
