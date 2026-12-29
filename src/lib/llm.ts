import type {
  AppSettings,
  CaseGroupQuestion,
  LeafQuestionType,
  QuestionItem,
  QuestionOption,
  SubQuestion,
} from '../types';
import { postJsonCompat } from './http';
import { EXPLAIN_SYSTEM_PROMPT, PARSE_SYSTEM_PROMPT, buildChunkUserPrompt } from './prompt';
import { createId, normalizeAnswerKeys } from './helpers';

function buildChatUrl(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  if (clean.endsWith('/chat/completions')) return clean;
  return `${clean}/chat/completions`;
}

function extractChatContent(rawText: string, status: number): string {
  if (status < 200 || status >= 300) {
    let detail = rawText.slice(0, 240);
    try {
      const parsed = JSON.parse(rawText);
      detail = parsed?.error?.message || parsed?.message || detail;
    } catch {
      // keep raw slice
    }
    const err = new Error(`API 错误 (${status}): ${detail}`);
    (err as Error & { status?: number }).status = status;
    throw err;
  }

  let json: any;
  try {
    json = JSON.parse(rawText);
  } catch {
    throw new Error('接口返回内容不是合法 JSON');
  }

  const content = json?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('模型返回内容为空');
  }
  return content;
}

function stripJsonFence(text: string): string {
  let s = text.trim();
  if (s.startsWith('```')) {
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }
  // 容错截取最外层 JSON 对象
  const first = s.indexOf('{');
  const last = s.lastIndexOf('}');
  if (first >= 0 && last > first) {
    s = s.slice(first, last + 1);
  }
  return s.trim();
}

function normalizeOptions(raw: unknown, type: LeafQuestionType): QuestionOption[] {
  if (type === 'boolean') {
    return [
      { key: 'A', text: '正确' },
      { key: 'B', text: '错误' },
    ];
  }
  if (!Array.isArray(raw)) return [];
  const options: QuestionOption[] = [];
  raw.forEach((opt: any, idx) => {
    if (!opt || typeof opt !== 'object') return;
    const rawKey = String(opt.key ?? String.fromCharCode(65 + idx))
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const text = String(opt.text ?? '').trim();
    if (text) {
      options.push({ key: rawKey || String.fromCharCode(65 + idx), text });
    }
  });
  return options;
}

function normalizeSubQuestion(raw: any, fallbackPage: number): SubQuestion | null {
  if (!raw || typeof raw !== 'object') return null;
  const rawType = String(raw.type || '').toLowerCase();
  const type: LeafQuestionType =
    rawType === 'multiple' ? 'multiple' : rawType === 'boolean' ? 'boolean' : 'single';
  const stem = String(raw.stem || '').trim();
  if (!stem) return null;

  const options = normalizeOptions(raw.options, type);
  if (type !== 'boolean' && options.length < 2) return null;

  const answer = normalizeAnswerKeys(raw.answer, type);
  if (answer.length === 0) return null;

  const sourcePage = Number.isFinite(Number(raw.sourcePage))
    ? Math.max(1, Math.round(Number(raw.sourcePage)))
    : fallbackPage;

  const explanation =
    typeof raw.explanation === 'string' && raw.explanation.trim()
      ? raw.explanation.trim()
      : null;

  return {
    id: createId('q'),
    type,
    stem,
    options,
    answer,
    explanation,
    sourcePage,
    possiblyIncomplete: Boolean(raw.possiblyIncomplete),
  };
}

function normalizeQuestionList(rawJson: any, fallbackPage: number): QuestionItem[] {
  const arr = Array.isArray(rawJson?.questions)
    ? rawJson.questions
    : Array.isArray(rawJson)
    ? rawJson
    : null;
  if (!arr) {
    throw new Error('JSON 缺少 questions 数组');
  }

  const results: QuestionItem[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    if (String(item.type || '').toLowerCase() === 'case_group') {
      const sharedStem = String(item.sharedStem || item.stem || '').trim();
      const sourcePage = Number.isFinite(Number(item.sourcePage))
        ? Math.max(1, Math.round(Number(item.sourcePage)))
        : fallbackPage;
      const rawSubs = Array.isArray(item.subQuestions) ? item.subQuestions : [];
      const subQuestions: SubQuestion[] = [];
      for (const s of rawSubs) {
        const norm = normalizeSubQuestion(s, sourcePage);
        if (norm) subQuestions.push(norm);
      }
      if (sharedStem && subQuestions.length > 0) {
        const cg: CaseGroupQuestion = {
          id: createId('cg'),
          type: 'case_group',
          sharedStem,
          subQuestions,
          sourcePage,
          possiblyIncomplete: Boolean(item.possiblyIncomplete),
        };
        results.push(cg);
      } else if (subQuestions.length > 0) {
        // 如果模型漏了 sharedStem，降级为普通小题避免丢题
        results.push(...subQuestions);
      }
    } else {
      const norm = normalizeSubQuestion(item, fallbackPage);
      if (norm) results.push(norm);
    }
  }
  return results;
}

export async function testApiConnection(settings: AppSettings): Promise<string> {
  if (!settings.apiKey.trim()) {
    throw new Error('请先填写 API Key');
  }
  const url = buildChatUrl(settings.baseUrl);
  const res = await postJsonCompat({
    url,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: settings.model.trim() || 'deepseek-chat',
      messages: [{ role: 'user', content: '请只回复 OK' }],
      max_tokens: 8,
      temperature: 0,
    }),
    timeoutMs: 25000,
  });
  const content = extractChatContent(res.text, res.status);
  return content.trim();
}

export async function parseChunkWithLLM(
  settings: AppSettings,
  chunkText: string,
  prevContext: string,
  startPage: number,
  endPage: number
): Promise<QuestionItem[]> {
  if (!settings.apiKey.trim()) {
    throw new Error('尚未配置 API Key，请先到设置页填写');
  }
  const url = buildChatUrl(settings.baseUrl);
  const userPrompt = buildChunkUserPrompt(chunkText, prevContext, startPage, endPage);

  const res = await postJsonCompat({
    url,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: settings.model.trim() || 'deepseek-chat',
      messages: [
        { role: 'system', content: PARSE_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.1,
      max_tokens: 8192,
    }),
    timeoutMs: (settings.timeoutSec || 120) * 1000,
  });

  const content = extractChatContent(res.text, res.status);
  const cleaned = stripJsonFence(content);
  let parsed: any;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`模型返回 JSON 格式损坏: ${err instanceof Error ? err.message : 'parse error'}`);
  }
  return normalizeQuestionList(parsed, startPage);
}

export async function generateAiExplanation(
  settings: AppSettings,
  params: {
    sharedStem?: string | null;
    question: SubQuestion;
  }
): Promise<string> {
  if (!settings.apiKey.trim()) {
    throw new Error('请先在设置页填写 API Key');
  }
  const { sharedStem, question } = params;
  const optLines = question.options.map((o) => `${o.key}. ${o.text}`).join('\n');
  const typeLabel =
    question.type === 'multiple' ? '多选题' : question.type === 'boolean' ? '判断题' : '单选题';

  const userParts: string[] = [`题型：${typeLabel}`];
  if (sharedStem) userParts.push(`共用题干：\n${sharedStem}`);
  userParts.push(`题干：\n${question.stem}`);
  userParts.push(`选项：\n${optLines}`);
  userParts.push(`标准答案：${question.answer.join(', ')}`);

  const url = buildChatUrl(settings.baseUrl);
  const res = await postJsonCompat({
    url,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: settings.model.trim() || 'deepseek-chat',
      messages: [
        { role: 'system', content: EXPLAIN_SYSTEM_PROMPT },
        { role: 'user', content: userParts.join('\n\n') },
      ],
      temperature: 0.3,
      max_tokens: 600,
    }),
    timeoutMs: 60000,
  });

  return extractChatContent(res.text, res.status).trim();
}
