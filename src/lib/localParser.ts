import type { CaseGroupQuestion, QuestionItem, QuestionOption, SubQuestion } from '../types';
import type { ExtractedPage } from './pdf';
import { createId, normalizeAnswerKeys } from './helpers';

interface TaggedLine {
  text: string;
  page: number;
}

const SECTION_HEADER_RE =
  /^(?:口腔[\u4e00-\u9fa5A-Za-z0-9()（）\s]*型题\s*\d*[)）]?|[一二三四五六七八九十]+[、.．]\s*(?:A1|A2|A3|A4|B1|X)\s*型题[:：]?|A[1-4]\s*型题[:：]?|B1?\s*型题[:：]?)$/i;

const SHARED_GROUP_RE =
  /^[（(]\s*(\d+)\s*[-~～—–至]\s*(\d+)\s*题\s*(共用题干|共用备选答案)\s*[)）]/;

const QUESTION_START_RE = /^(\d{1,4})\s*[.、．]\s*(.+)$/;
const OPTION_START_RE = /^([A-H])\s*[.、．)）]\s*(.*)$/;
const ANSWER_LINE_RE =
  /^(?:正确答案|参考答案|标准答案|答案)\s*[:：]?\s*(.+)$/;
const EXPLAIN_LINE_RE = /^(?:答案解析|题目解析|试题解析|解析)\s*[:：]?\s*(.*)$/;

function parseGroupedAnswers(raw: string): Map<number, string[]> {
  const map = new Map<number, string[]>();
  // 匹配例如：1. A; 2. C; 3. A  或  1.A；2.BC；3.D  或  1.A 2.C
  const re = /(\d+)\s*[.、．:：]?\s*([A-H]+(?:\s*[,，、]\s*[A-H]+)*)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const qNum = Number(m[1]);
    const letters = m[2]
      .toUpperCase()
      .replace(/[^A-H]/g, '')
      .split('');
    if (Number.isFinite(qNum) && letters.length > 0) {
      map.set(qNum, Array.from(new Set(letters)).sort());
    }
  }
  return map;
}

function parseSingleAnswer(raw: string): string[] {
  const clean = raw.trim();
  if (/^(正确|对|√|T|TRUE)$/i.test(clean)) return ['A'];
  if (/^(错误|错|×|F|FALSE)$/i.test(clean)) return ['B'];
  return normalizeAnswerKeys(clean, 'single');
}

function buildOptionsFromLines(lines: string[]): QuestionOption[] {
  const options: QuestionOption[] = [];
  for (const line of lines) {
    const m = OPTION_START_RE.exec(line);
    if (m) {
      options.push({ key: m[1].toUpperCase(), text: m[2].trim() });
    } else if (options.length > 0) {
      options[options.length - 1].text += line;
    }
  }
  return options;
}

/**
 * 免 API 本地规则解析器：
 * 专为排版规整的考试题库设计（支持 A1/A2 单选、多选、判断、A3/A4 共用题干、B1 共用备选答案）。
 */
export function parsePagesLocally(pages: ExtractedPage[]): {
  items: QuestionItem[];
  subQuestionCount: number;
} {
  const taggedLines: TaggedLine[] = [];
  for (const p of pages) {
    const rawLines = (p.text || '').split(/\r?\n/);
    for (const rl of rawLines) {
      const t = rl.trim();
      if (!t) continue;
      // 跳过纯页码数字
      if (/^\d{1,3}$/.test(t)) continue;
      taggedLines.push({ text: t, page: p.pageNumber });
    }
  }

  const items: QuestionItem[] = [];
  let i = 0;

  while (i < taggedLines.length) {
    const cur = taggedLines[i];

    // 1. 跳过大标题/题型说明
    if (SECTION_HEADER_RE.test(cur.text)) {
      i++;
      continue;
    }

    // 2. 共用题干 (A3/A4) 或 共用备选答案 (B1)
    const groupMatch = SHARED_GROUP_RE.exec(cur.text);
    if (groupMatch) {
      const groupStartPage = cur.page;
      const isB1 = groupMatch[3] === '共用备选答案';
      i++;

      const sharedStemParts: string[] = [];
      const sharedOptionLines: string[] = [];
      const rawSubs: Array<{
        num: number;
        page: number;
        stemLines: string[];
        optionLines: string[];
      }> = [];
      let answerRaw = '';

      // 读到本组正确答案行结束（或遇到下一个共用题组/大标题）
      let inSubs = false;
      while (i < taggedLines.length) {
        const line = taggedLines[i];
        if (SHARED_GROUP_RE.test(line.text) || SECTION_HEADER_RE.test(line.text)) {
          break;
        }
        const ansMatch = ANSWER_LINE_RE.exec(line.text);
        if (ansMatch) {
          answerRaw = ansMatch[1].trim();
          i++;
          // 若答案跨行（如 "1.A; 2.B; 3." 换行 "C; 4.D"）继续拼接
          while (i < taggedLines.length) {
            const nxt = taggedLines[i].text;
            if (
              SHARED_GROUP_RE.test(nxt) ||
              SECTION_HEADER_RE.test(nxt) ||
              QUESTION_START_RE.test(nxt) && !/^\d+\s*[.、．]?\s*[A-H]\s*[;；,.、]?\s*$/i.test(nxt)
            ) {
              break;
            }
            if (/^[\dA-H.\s;；,，、:：]+$/i.test(nxt)) {
              answerRaw += ' ' + nxt;
              i++;
            } else {
              break;
            }
          }
          break;
        }

        const qMatch = QUESTION_START_RE.exec(line.text);
        const optMatch = OPTION_START_RE.exec(line.text);

        if (isB1) {
          if (!inSubs && (optMatch || sharedOptionLines.length > 0) && !qMatch) {
            sharedOptionLines.push(line.text);
            i++;
            continue;
          }
          if (qMatch) {
            inSubs = true;
            rawSubs.push({
              num: Number(qMatch[1]),
              page: line.page,
              stemLines: [qMatch[2].trim()],
              optionLines: [],
            });
            i++;
            continue;
          }
          if (inSubs && rawSubs.length > 0) {
            rawSubs[rawSubs.length - 1].stemLines.push(line.text);
            i++;
            continue;
          }
        } else {
          // A3 / A4 共用题干
          if (qMatch && (!inSubs || !optMatch)) {
            inSubs = true;
            rawSubs.push({
              num: Number(qMatch[1]),
              page: line.page,
              stemLines: [qMatch[2].trim()],
              optionLines: [],
            });
            i++;
            continue;
          }
          if (!inSubs) {
            sharedStemParts.push(line.text);
            i++;
            continue;
          }
          if (rawSubs.length > 0) {
            const sub = rawSubs[rawSubs.length - 1];
            if (optMatch || sub.optionLines.length > 0) {
              sub.optionLines.push(line.text);
            } else {
              sub.stemLines.push(line.text);
            }
            i++;
            continue;
          }
        }
        i++;
      }

      const ansMap = parseGroupedAnswers(answerRaw);
      const sharedOptions = isB1 ? buildOptionsFromLines(sharedOptionLines) : [];
      const subQuestions: SubQuestion[] = [];

      for (const s of rawSubs) {
        const opts = isB1 ? sharedOptions : buildOptionsFromLines(s.optionLines);
        const ans = ansMap.get(s.num) || [];
        if (opts.length < 2 || ans.length === 0) continue;
        subQuestions.push({
          id: createId('q'),
          type: ans.length > 1 ? 'multiple' : 'single',
          stem: s.stemLines.join(''),
          options: opts,
          answer: ans,
          explanation: null,
          sourcePage: s.page,
        });
      }

      if (subQuestions.length > 0) {
        const sharedStem = isB1
          ? `【共用备选答案】\n${sharedOptions.map((o) => `${o.key}. ${o.text}`).join('\n')}`
          : sharedStemParts.join('');
        const cg: CaseGroupQuestion = {
          id: createId('cg'),
          type: 'case_group',
          sharedStem: sharedStem || '共用题干',
          subQuestions,
          sourcePage: groupStartPage,
        };
        items.push(cg);
      }
      continue;
    }

    // 3. 普通单题（A1 / A2 / 单选 / 多选 / 判断）
    const qMatch = QUESTION_START_RE.exec(cur.text);
    if (qMatch) {
      const startPage = cur.page;
      const stemLines = [qMatch[2].trim()];
      const optionLines: string[] = [];
      let answerRaw: string | null = null;
      const explainLines: string[] = [];
      i++;

      while (i < taggedLines.length) {
        const line = taggedLines[i];
        if (SHARED_GROUP_RE.test(line.text) || SECTION_HEADER_RE.test(line.text)) {
          break;
        }
        const ansMatch = ANSWER_LINE_RE.exec(line.text);
        if (ansMatch) {
          answerRaw = ansMatch[1].trim();
          i++;
          // 继续检查紧随其后的解析行
          if (i < taggedLines.length) {
            const exMatch = EXPLAIN_LINE_RE.exec(taggedLines[i].text);
            if (exMatch) {
              if (exMatch[1]) explainLines.push(exMatch[1].trim());
              i++;
              while (i < taggedLines.length) {
                const nxt = taggedLines[i].text;
                if (
                  QUESTION_START_RE.test(nxt) ||
                  SHARED_GROUP_RE.test(nxt) ||
                  SECTION_HEADER_RE.test(nxt)
                ) {
                  break;
                }
                explainLines.push(nxt);
                i++;
              }
            }
          }
          break;
        }
        const optMatch = OPTION_START_RE.exec(line.text);
        if (optMatch || optionLines.length > 0) {
          optionLines.push(line.text);
          i++;
          continue;
        }
        // 还没进入选项区，且如果遇到下一个数字题号且当前没有选项，说明刚才那行只是噪音
        if (QUESTION_START_RE.test(line.text) && optionLines.length === 0) {
          break;
        }
        stemLines.push(line.text);
        i++;
      }

      if (answerRaw !== null) {
        const opts = buildOptionsFromLines(optionLines);
        const ans = parseSingleAnswer(answerRaw);
        const isBoolean = opts.length === 0 && /^(正确|错误|对|错|√|×|T|F|TRUE|FALSE)$/i.test(answerRaw.trim());

        if (isBoolean) {
          items.push({
            id: createId('q'),
            type: 'boolean',
            stem: stemLines.join(''),
            options: [
              { key: 'A', text: '正确' },
              { key: 'B', text: '错误' },
            ],
            answer: ans,
            explanation: explainLines.length > 0 ? explainLines.join('\n') : null,
            sourcePage: startPage,
          });
        } else if (opts.length >= 2 && ans.length > 0) {
          items.push({
            id: createId('q'),
            type: ans.length > 1 ? 'multiple' : 'single',
            stem: stemLines.join(''),
            options: opts,
            answer: ans,
            explanation: explainLines.length > 0 ? explainLines.join('\n') : null,
            sourcePage: startPage,
          });
        }
      }
      continue;
    }

    i++;
  }

  let subQuestionCount = 0;
  for (const it of items) {
    subQuestionCount += it.type === 'case_group' ? it.subQuestions.length : 1;
  }

  return { items, subQuestionCount };
}
