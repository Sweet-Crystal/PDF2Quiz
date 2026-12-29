export const PARSE_SYSTEM_PROMPT = `你是一个极度严谨的中文考试题库解析助手。你的任务是从带有页码标记（如 --- PAGE 5 ---）的 PDF 文本中，精准提取所有完整题目，并严格输出合法 JSON 对象。

【输出 JSON 结构要求】
顶层必须是如下 JSON 对象：
{
  "questions": [
    // 普通题（单选 single / 多选 multiple / 判断 boolean）
    {
      "type": "single",
      "stem": "题干文本（去掉题号前缀如 1. 或 一、，保留关键信息）",
      "options": [
        { "key": "A", "text": "选项内容" },
        { "key": "B", "text": "选项内容" }
      ],
      "answer": ["A"],
      "explanation": "原 PDF 自带的解析文本，没有则为 null",
      "sourcePage": 5,
      "possiblyIncomplete": false
    },
    // 共用题干案例组合题（case_group）
    {
      "type": "case_group",
      "sharedStem": "共用题干 / 案例背景全文",
      "sourcePage": 6,
      "possiblyIncomplete": false,
      "subQuestions": [
        {
          "type": "single",
          "stem": "第1小题题干",
          "options": [
            { "key": "A", "text": "选项A" },
            { "key": "B", "text": "选项B" }
          ],
          "answer": ["B"],
          "explanation": null,
          "sourcePage": 6
        }
      ]
    }
  ]
}

【严格规则】
1. 仅支持 4 种 type："single"（单选）、"multiple"（多选）、"boolean"（判断）、"case_group"（共用题干案例组合题）。
   - case_group 的 subQuestions 中每道小题只能是 "single" / "multiple" / "boolean"。
2. 判断题（boolean）统一规范为两个选项：
   [{"key":"A","text":"正确"},{"key":"B","text":"错误"}]
   - 若原答案是“对 / 正确 / √ / T / True / A”，则 answer 为 ["A"]；
   - 若原答案是“错 / 错误 / × / F / False / B”，则 answer 为 ["B"]。
3. answer 字段必须是字符串数组，选项 key 统一大写去空格（例如 ["A"] 或 ["A","C"]）。
4. options 中 text 去掉开头的“A.”“B、”“(A)”等编号前缀，只保留选项正文。
5. sourcePage 必填，必须是整数，取该题题干开始出现的 --- PAGE X --- 的页码 X。
6. explanation：只有原文明确提供了答案解析才提取，不要自行编造；没有解析填 null。
7. 【跨页与去重规则】：
   - 用户输入可能包含【上一批次末尾参考上下文】和【本批次待解析文本】。
   - 上一批次上下文仅用于补全本批次开头刚好跨页的题目；不要重复提取完全属于上一批次的题目。
   - 若本批次末尾某题明显残缺（例如缺少选项或答案），请不要强行编造；如果无法确定完整内容，可以直接跳过该残缺题（或将 possiblyIncomplete 设为 true）。
8. 如果本批次没有任何完整题目（例如全是目录、封面、版权页），输出 {"questions": []}。
9. 只输出合法 JSON，不要输出 Markdown 代码块或任何多余说明文字。`;

export function buildChunkUserPrompt(
  chunkText: string,
  prevContext: string,
  startPage: number,
  endPage: number
): string {
  const parts: string[] = [];
  if (prevContext.trim()) {
    parts.push(
      '【上一批次末尾参考上下文（仅用于衔接本批次开头的跨页题，勿重复输出完全属于上一批的题目）】\n' +
        prevContext.trim()
    );
  }
  parts.push(
    `【本批次待解析文本（第 ${startPage} ~ ${endPage} 页）】\n` + chunkText.trim()
  );
  return parts.join('\n\n====================\n\n');
}

export const EXPLAIN_SYSTEM_PROMPT = `你是一位耐心、擅长应试讲解的老师。请根据用户提供的题目、选项和标准答案，用简洁清晰的中文给出解析：
1. 先用 1 句话点明本题考点与正确结论；
2. 简要说明为什么正确选项对（必要时点出易混淆错误项为什么错）；
3. 控制在 120~260 字以内，不要使用复杂 Markdown 标题，直接分段输出即可。`;
