import { useEffect, useState } from 'react';
import { db } from '../db';
import type { QuestionBank } from '../types';
import { todayDateStr } from '../lib/helpers';
import { ProgressBar } from '../components/ProgressBar';

interface BankStatRow {
  bank: QuestionBank;
  answered: number;
  correct: number;
  slashed: number;
  wrong: number;
}

export function StatsPage() {
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [totalAnswered, setTotalAnswered] = useState(0);
  const [totalCorrect, setTotalCorrect] = useState(0);
  const [todayAnswered, setTodayAnswered] = useState(0);
  const [totalSlashed, setTotalSlashed] = useState(0);
  const [totalWrong, setTotalWrong] = useState(0);
  const [rows, setRows] = useState<BankStatRow[]>([]);

  useEffect(() => {
    async function load() {
      const today = todayDateStr();
      const [banks, answers, slashed, wrong] = await Promise.all([
        db.banks.orderBy('createdAt').reverse().toArray(),
        db.answers.toArray(),
        db.slashed.toArray(),
        db.wrongBook.toArray(),
      ]);

      const tq = banks.reduce((sum, b) => sum + b.totalSubQuestions, 0);
      const tc = answers.filter((a) => a.isCorrect).length;
      const td = answers.filter((a) => a.dateStr === today).length;

      const bankRows: BankStatRow[] = banks.map((bank) => {
        const ba = answers.filter((a) => a.bankId === bank.id);
        return {
          bank,
          answered: ba.length,
          correct: ba.filter((a) => a.isCorrect).length,
          slashed: slashed.filter((s) => s.bankId === bank.id).length,
          wrong: wrong.filter((w) => w.bankId === bank.id).length,
        };
      });

      setTotalQuestions(tq);
      setTotalAnswered(answers.length);
      setTotalCorrect(tc);
      setTodayAnswered(td);
      setTotalSlashed(slashed.length);
      setTotalWrong(wrong.length);
      setRows(bankRows);
    }
    load();
  }, []);

  const overallAcc =
    totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-6 pt-4">
      <header className="safe-top">
        <h1 className="text-xl font-bold text-ink-900">学习统计</h1>
        <p className="text-xs text-ink-500">所有数据保存在本地设备，随时回顾进步</p>
      </header>

      {/* 概览指标卡片 */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label="今日刷题" value={`${todayAnswered}`} sub="道小题" accent="text-brand-600" />
        <StatCard label="累计已刷" value={`${totalAnswered}`} sub={`/ ${totalQuestions} 题`} />
        <StatCard
          label="整体正确率"
          value={totalAnswered > 0 ? `${overallAcc}%` : '--'}
          sub={`答对 ${totalCorrect} 题`}
          accent="text-emerald-700"
        />
        <StatCard label="已斩掌握" value={`${totalSlashed}`} sub="道题目" accent="text-brand-700" />
        <StatCard label="错题待复习" value={`${totalWrong}`} sub="道题目" accent="text-rose-600" />
        <StatCard label="题库数量" value={`${rows.length}`} sub="份 PDF" />
      </section>

      {/* 各题库明细 */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold text-ink-500">各题库进度明细</h2>
        {rows.length === 0 ? (
          <div className="rounded-2xl border border-paper-200 bg-paper-50 p-8 text-center text-sm text-ink-500">
            导入题库并开始刷题后，这里会展示各题库统计。
          </div>
        ) : (
          rows.map(({ bank, answered, correct, slashed, wrong }) => {
            const pct =
              bank.totalSubQuestions > 0
                ? Math.round((answered / bank.totalSubQuestions) * 100)
                : 0;
            const acc = answered > 0 ? Math.round((correct / answered) * 100) : null;
            return (
              <div
                key={bank.id}
                className="space-y-2 rounded-2xl border border-paper-200 bg-paper-50 p-4 shadow-card"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-ink-900">{bank.name}</span>
                  <span className="shrink-0 text-xs font-semibold text-brand-700">
                    {acc !== null ? `正确率 ${acc}%` : '暂未作答'}
                  </span>
                </div>
                <ProgressBar value={pct} heightClass="h-1.5" />
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-500">
                  <span>
                    进度 {answered}/{bank.totalSubQuestions} ({pct}%)
                  </span>
                  <span>已斩 {slashed}</span>
                  <span>错题 {wrong}</span>
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  accent = 'text-ink-900',
}: {
  label: string;
  value: string;
  sub: string;
  accent?: string;
}) {
  return (
    <div className="rounded-2xl border border-paper-200 bg-paper-50 p-4 shadow-card">
      <div className="text-xs font-medium text-ink-500">{label}</div>
      <div className={`mt-1 text-2xl font-bold tracking-tight ${accent}`}>{value}</div>
      <div className="mt-0.5 text-[11px] text-ink-400">{sub}</div>
    </div>
  );
}
