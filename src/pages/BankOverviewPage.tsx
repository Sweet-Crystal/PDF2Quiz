import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, FilePlus2, RotateCcw } from 'lucide-react';
import { db, getAllFlattenedQuestions, resetBankProgress } from '../db';
import type { AnswerRecord, AppRoute, FlattenedQuestion, QuestionBank } from '../types';
import { appendFileToBank } from '../lib/importer';

interface BankOverviewPageProps {
  bankId: string;
  onNavigate: (route: AppRoute) => void;
  onBack: () => void;
  onRefreshCounts: () => void;
}

type SlashFilter = 'all' | 'slashed' | 'unslashed';
type TypeFilter = 'all' | 'single' | 'multiple' | 'boolean' | 'case_group';
type CategoryFilter = 'all' | 'wrong' | 'favorite' | 'unanswered';
type StudyMode = 'practice' | 'recite';

export function BankOverviewPage({
  bankId,
  onNavigate,
  onBack,
  onRefreshCounts,
}: BankOverviewPageProps) {
  const [bank, setBank] = useState<QuestionBank | null>(null);
  const [flats, setFlats] = useState<Array<FlattenedQuestion & { displayNum: number }>>([]);
  const [answers, setAnswers] = useState<Map<string, AnswerRecord>>(new Map());
  const [slashedIds, setSlashedIds] = useState<Set<string>>(new Set());
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [wrongIds, setWrongIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const appendInputRef = useRef<HTMLInputElement | null>(null);

  const [slashFilter, setSlashFilter] = useState<SlashFilter>('unslashed');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [catFilter, setCatFilter] = useState<CategoryFilter>('all');
  const [studyMode, setStudyMode] = useState<StudyMode>('practice');

  const load = async () => {
    setLoading(true);
    const [b, flatRows, ansRows, slashRows, favRows, wrongRows] = await Promise.all([
      db.banks.get(bankId),
      getAllFlattenedQuestions(bankId),
      db.answers.where('bankId').equals(bankId).toArray(),
      db.slashed.where('bankId').equals(bankId).toArray(),
      db.favorites.where('bankId').equals(bankId).toArray(),
      db.wrongBook.where('bankId').equals(bankId).toArray(),
    ]);

    setBank(b ?? null);
    setFlats(flatRows.map((item, idx) => ({ ...item, displayNum: idx + 1 })));
    setAnswers(new Map(ansRows.map((a) => [a.questionId, a])));
    setSlashedIds(new Set(slashRows.map((s) => s.questionId)));
    setFavoriteIds(new Set(favRows.map((f) => f.questionId)));
    setWrongIds(new Set(wrongRows.map((w) => w.questionId)));
    setLoading(false);
    onRefreshCounts();
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bankId]);

  const filtered = useMemo(() => {
    return flats.filter((item) => {
      const isSlashed = slashedIds.has(item.questionId);
      if (slashFilter === 'slashed' && !isSlashed) return false;
      if (slashFilter === 'unslashed' && isSlashed) return false;

      if (typeFilter === 'case_group') {
        if (!item.sharedStem) return false;
      } else if (typeFilter !== 'all') {
        if (item.sub.type !== typeFilter) return false;
      }

      const rec = answers.get(item.questionId);
      if (catFilter === 'wrong' && !wrongIds.has(item.questionId) && rec?.isCorrect !== false) {
        return false;
      }
      if (catFilter === 'favorite' && !favoriteIds.has(item.questionId)) return false;
      if (catFilter === 'unanswered' && rec) return false;

      return true;
    });
  }, [flats, slashedIds, favoriteIds, wrongIds, answers, slashFilter, typeFilter, catFilter]);

  const summary = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    let unanswered = 0;
    for (const item of filtered) {
      const rec = answers.get(item.questionId);
      if (!rec) unanswered++;
      else if (rec.isCorrect) correct++;
      else wrong++;
    }
    const answered = correct + wrong;
    const rate = answered > 0 ? ((correct / answered) * 100).toFixed(1) : '0.0';
    return { total: filtered.length, correct, wrong, unanswered, rate };
  }, [filtered, answers]);

  const handleReset = async () => {
    if (!bank) return;
    if (!window.confirm(`确定重置「${bank.name}」的作答记录吗？`)) return;
    await resetBankProgress(bankId);
    await load();
  };

  const handleJump = (item: FlattenedQuestion) => {
    onNavigate({
      name: 'practice',
      bankId,
      mode: 'single_jump',
      studyMode,
      initialParentId: item.parentId,
      initialSubIndex: item.subIndex >= 0 ? item.subIndex : 0,
      filterQuestionIds: filtered.map((f) => f.questionId),
    });
  };

  const handleAppendSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (
      !lower.endsWith('.docx') &&
      !lower.endsWith('.doc') &&
      !lower.endsWith('.pdf') &&
      file.type !== 'application/pdf'
    ) {
      window.alert('请选择 .docx / .doc（Word）或 .pdf 文件');
      return;
    }
    const promise = appendFileToBank(bankId, file);
    onNavigate({ name: 'import', bankId });
    promise.catch(() => {});
  };

  const pillClass = (active: boolean) =>
    active
      ? 'rounded-full bg-[#d65a47] px-3.5 py-1 text-[13px] font-medium text-white shadow-sm transition-colors'
      : 'rounded-full bg-paper-100 px-3.5 py-1 text-[13px] font-normal text-ink-700 transition-colors active:bg-paper-200';

  return (
    <div className="flex h-full flex-col bg-paper-50">
      {/* 顶部栏 */}
      <header className="safe-top flex shrink-0 items-center justify-between border-b border-paper-200 bg-paper-50 px-3 py-3">
        <button
          type="button"
          onClick={onBack}
          className="rounded-full p-1 text-ink-900 active:bg-paper-200"
          aria-label="返回"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>
        <h1 className="mx-2 truncate text-[17px] font-bold text-ink-900">
          {bank?.name || '题库'}
        </h1>
        <div className="flex shrink-0 items-center gap-1.5">
          <input
            ref={appendInputRef}
            type="file"
            accept=".docx,.doc,.pdf,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="hidden"
            onChange={handleAppendSelected}
          />
          <button
            type="button"
            onClick={() => appendInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-full border border-paper-300 bg-paper-100 px-2.5 py-1 text-[11px] font-medium text-ink-700 active:bg-paper-200"
            aria-label="追加 Word 或 PDF 题目到本题库"
            data-tip="从 Word 或 PDF 导入新题目追加到当前题库（自动去重）"
            title="追加 Word/PDF 题目到本题库"
          >
            <FilePlus2 className="h-3.5 w-3.5 text-brand-600" />
            <span>追加</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded-full border border-paper-300 bg-paper-100 px-2.5 py-1 text-[11px] font-medium text-ink-700 active:bg-paper-200"
            aria-label="重置本题库作答记录"
            data-tip="清空本题库的作答记录和进度，保留题目与已斩状态"
            title="重置作答进度"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>重置</span>
          </button>
        </div>
      </header>

      {/* 四行筛选器（复刻参考图布局） */}
      <section className="shrink-0 space-y-3 border-b border-paper-200 bg-paper-50 px-4 py-3.5">
        <div className="flex items-center gap-3">
          <span className="w-8 shrink-0 text-[13px] text-ink-400">斩题</span>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setSlashFilter('all')} className={pillClass(slashFilter === 'all')}>
              全部
            </button>
            <button
              type="button"
              onClick={() => setSlashFilter('slashed')}
              className={pillClass(slashFilter === 'slashed')}
            >
              已斩
            </button>
            <button
              type="button"
              onClick={() => setSlashFilter('unslashed')}
              className={pillClass(slashFilter === 'unslashed')}
            >
              未斩
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="w-8 shrink-0 text-[13px] text-ink-400">题型</span>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', '全部'],
                ['single', '单选'],
                ['multiple', '多选'],
                ['boolean', '判断'],
                ['case_group', '案例题'],
              ] as Array<[TypeFilter, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setTypeFilter(val)}
                className={pillClass(typeFilter === val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="w-8 shrink-0 text-[13px] text-ink-400">分类</span>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', '全部'],
                ['wrong', '做错的'],
                ['favorite', '收藏的'],
                ['unanswered', '未做的'],
              ] as Array<[CategoryFilter, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setCatFilter(val)}
                className={pillClass(catFilter === val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="w-8 shrink-0 text-[13px] text-ink-400">模式</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStudyMode('practice')}
              className={pillClass(studyMode === 'practice')}
            >
              练习模式
            </button>
            <button
              type="button"
              onClick={() => setStudyMode('recite')}
              className={pillClass(studyMode === 'recite')}
            >
              背题模式
            </button>
          </div>
        </div>
      </section>

      {/* 圆形题号网格（5 列自适应） */}
      <main className="soft-scroll flex-1 overflow-y-auto bg-paper-50 px-5 py-6">
        {loading ? (
          <div className="py-12 text-center text-sm text-ink-400">正在加载题目…</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm font-medium text-ink-700">当前筛选条件下没有题目</p>
            <p className="mt-1 text-xs text-ink-400">试试切换上方「斩题 / 题型 / 分类」筛选条件</p>
          </div>
        ) : (
          <div className="mx-auto grid max-w-md grid-cols-5 justify-items-center gap-x-3 gap-y-5">
            {filtered.map((item) => {
              const rec = answers.get(item.questionId);
              const isSlashed = slashedIds.has(item.questionId);
              let circleCls = 'bg-paper-100 text-ink-700 border border-paper-300';
              if (rec?.isCorrect) {
                circleCls = 'bg-[#7ec238] text-white border border-[#7ec238] shadow-sm';
              } else if (rec && !rec.isCorrect) {
                circleCls = 'bg-[#f05c49] text-white border border-[#f05c49] shadow-sm';
              }

              return (
                <button
                  key={item.questionId}
                  type="button"
                  onClick={() => handleJump(item)}
                  className={`relative flex h-14 w-14 items-center justify-center rounded-full text-[15px] font-medium transition-transform active:scale-95 ${circleCls}`}
                >
                  {item.displayNum}
                  {isSlashed && (
                    <span
                      className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-paper-50 bg-brand-600"
                      title="已斩"
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </main>

      {/* 底部统计栏（完全复刻参考图） */}
      <footer className="safe-bottom shrink-0 border-t border-paper-200 bg-paper-50 px-3 py-3 text-center text-[13px] text-ink-700">
        当前共{summary.total}题，对{summary.correct}题，错
        <span className="font-semibold text-[#d65a47]">{summary.wrong}</span>题，未做
        {summary.unanswered}题，正确率
        <span className="font-semibold text-[#d65a47]">{summary.rate}%</span>
      </footer>
    </div>
  );
}
