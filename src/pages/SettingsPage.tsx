import { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Loader2, Save, Wifi, XCircle } from 'lucide-react';
import { DEFAULT_API_KEY, getSettings, saveSettings } from '../db';
import type { AppSettings } from '../types';
import { testApiConnection } from '../lib/llm';

export function SettingsPage() {
  const [form, setForm] = useState<AppSettings>({
    id: 'default',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
    concurrency: 2,
    timeoutSec: 120,
    skipSlashed: true,
    darkMode: false,
  });
  const [showKey, setShowKey] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    getSettings().then(setForm);
  }, []);

  const handleSave = async () => {
    await saveSettings({
      ...form,
      baseUrl: form.baseUrl.trim() || 'https://api.deepseek.com/v1',
      model: form.model.trim() || 'deepseek-chat',
      apiKey: form.apiKey.trim(),
    });
    setSavedMsg('设置已保存到本地');
    window.setTimeout(() => setSavedMsg(null), 2200);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      await saveSettings(form);
      const reply = await testApiConnection(form);
      setTestResult({ ok: true, msg: `连接成功！模型响应：${reply}` });
    } catch (err) {
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : '连接失败',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-8 pt-4">
      <header className="safe-top">
        <h1 className="text-xl font-bold text-ink-900">设置</h1>
        <p className="text-xs text-ink-500">配置 DeepSeek（或任意 OpenAI 兼容接口）与刷题偏好</p>
      </header>

      <section className="space-y-4 rounded-2xl border border-paper-200 bg-paper-50 p-4 shadow-card">
        <h2 className="text-sm font-bold text-ink-900">API 配置</h2>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-ink-700">Base URL</span>
          <input
            type="url"
            value={form.baseUrl}
            onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
            placeholder="https://api.deepseek.com/v1"
            className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
          />
        </label>

        <label className="block space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-700">API Key</span>
            {DEFAULT_API_KEY && form.apiKey === DEFAULT_API_KEY && (
              <span className="rounded bg-brand-100 px-1.5 py-0.5 text-[10px] font-medium text-brand-700">
                已使用打包预置 Key
              </span>
            )}
          </div>
          <div className="relative">
            <input
              type={showKey ? 'text' : 'password'}
              value={form.apiKey}
              onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              placeholder="sk-..."
              className="w-full rounded-xl border border-paper-300 bg-white py-2.5 pl-3 pr-10 text-sm text-ink-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-ink-500 hover:bg-paper-100"
              aria-label="切换显隐"
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-ink-700">Model</span>
          <input
            type="text"
            value={form.model}
            onChange={(e) => setForm({ ...form, model: e.target.value })}
            placeholder="deepseek-chat"
            className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
          />
        </label>

        <div className="flex items-center justify-between pt-1">
          <div>
            <div className="text-xs font-medium text-ink-700">解析并发数（1~3）</div>
            <div className="text-[11px] text-ink-400">默认 2，网络不稳定或限流时可调为 1</div>
          </div>
          <div className="flex gap-1.5">
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setForm({ ...form, concurrency: n })}
                className={`h-8 w-9 rounded-lg border text-xs font-semibold ${
                  form.concurrency === n
                    ? 'border-brand-500 bg-brand-500 text-white'
                    : 'border-paper-300 bg-white text-ink-700'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-600"
          >
            <Save className="h-4 w-4" />
            保存设置
          </button>
          <button
            type="button"
            disabled={testing}
            onClick={handleTest}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-brand-300 bg-brand-50 px-4 py-2.5 text-sm font-semibold text-brand-700 hover:bg-brand-100 disabled:opacity-60"
          >
            {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wifi className="h-4 w-4" />}
            测试连接
          </button>
        </div>

        {savedMsg && <p className="text-center text-xs font-medium text-brand-700">{savedMsg}</p>}
        {testResult && (
          <div
            className={`flex items-start gap-2 rounded-xl p-3 text-xs ${
              testResult.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
            )}
            <span>{testResult.msg}</span>
          </div>
        )}
      </section>

      {/* 外观与刷题偏好 */}
      <section className="space-y-4 rounded-2xl border border-paper-200 bg-paper-50 p-4 shadow-card">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-ink-900">深色模式</div>
            <div className="mt-0.5 text-xs text-ink-500">
              夜间刷题更护眼，立即生效并自动记住
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(form.darkMode)}
            data-tip="切换浅色护眼 / 深色夜间模式"
            onClick={async () => {
              const nextDark = !form.darkMode;
              const next = { ...form, darkMode: nextDark };
              setForm(next);
              document.documentElement.classList.toggle('dark', nextDark);
              await saveSettings(next);
            }}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
              form.darkMode ? 'bg-brand-500' : 'bg-paper-300'
            }`}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                form.darkMode ? 'left-6' : 'left-1'
              }`}
            />
          </button>
        </div>

        <div className="border-t border-paper-200 pt-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-ink-900">常规刷题自动跳过已斩题目</div>
            <div className="mt-0.5 text-xs text-ink-500">
              开启后，被斩掉的题只在「已斩」标签页展示，不再打扰刷题
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={form.skipSlashed}
            data-tip="开启后常规刷题自动跳过已斩掉的题"
            onClick={async () => {
              const next = { ...form, skipSlashed: !form.skipSlashed };
              setForm(next);
              await saveSettings(next);
            }}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
              form.skipSlashed ? 'bg-brand-500' : 'bg-paper-300'
            }`}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                form.skipSlashed ? 'left-6' : 'left-1'
              }`}
            />
          </button>
        </div>
      </section>
    </div>
  );
}
