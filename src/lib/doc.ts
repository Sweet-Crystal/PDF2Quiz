import CFB from 'cfb';
import type { ExtractedPage } from './pdf';
import { extractDocxPages } from './docx';

export const MAX_DOC_BYTES = 50 * 1024 * 1024; // 50MB
const CHARS_PER_VIRTUAL_PAGE = 2200;

function readU16LE(buf: Uint8Array, offset: number): number {
  return buf[offset] | (buf[offset + 1] << 8);
}

function readU32LE(buf: Uint8Array, offset: number): number {
  return (
    (buf[offset] |
      (buf[offset + 1] << 8) |
      (buf[offset + 2] << 16) |
      (buf[offset + 3] << 24)) >>>
    0
  );
}

function decodeCompressedAnsi(bytes: Uint8Array): string {
  // Word 97-2003 fCompressed 文本为单字节 Windows-1252/ASCII
  try {
    return new TextDecoder('windows-1252').decode(bytes);
  } catch {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      out += String.fromCharCode(bytes[i]);
    }
    return out;
  }
}

function decodeUtf16LE(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-16le').decode(bytes);
  } catch {
    let out = '';
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode(bytes[i] | (bytes[i + 1] << 8));
    }
    return out;
  }
}

function cleanWordText(raw: string): string {
  // 去掉 Word 域代码指令段 (\x13 ... \x14) 保留显示结果，去掉 \x15 结束符
  let s = raw.replace(/\x13[^\x14\x15]*\x14/g, '').replace(/[\x13\x14\x15]/g, '');
  // 表格单元格/行分隔符转换行或制表
  s = s.replace(/\x07/g, '\n');
  // 换行与分页符统一
  s = s.replace(/\r\n?/g, '\n').replace(/[\x0b\x0c]/g, '\n');
  // 去除剩余不可见控制字符（保留 \n \t）
  s = s.replace(/[\x00-\x08\x0e-\x1f]/g, '');
  // 合并过多空行
  s = s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

function splitIntoVirtualPages(rawText: string): { pageCount: number; pages: ExtractedPage[] } {
  const paragraphs = rawText.split(/\n+/);
  const pages: ExtractedPage[] = [];
  let buf: string[] = [];
  let bufLen = 0;

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    if (bufLen + trimmed.length > CHARS_PER_VIRTUAL_PAGE && buf.length > 0) {
      pages.push({
        pageNumber: pages.length + 1,
        text: buf.join('\n'),
      });
      buf = [trimmed];
      bufLen = trimmed.length;
    } else {
      buf.push(trimmed);
      bufLen += trimmed.length + 1;
    }
  }

  if (buf.length > 0) {
    pages.push({
      pageNumber: pages.length + 1,
      text: buf.join('\n'),
    });
  }

  return { pageCount: pages.length, pages };
}

/**
 * 纯前端读取老版 Word (.doc, OLE2 97-2003 二进制) 文档纯文本。
 * 兼容把 .docx 改名为 .doc 的情况，并支持中英文 Unicode piece table 解析。
 */
export async function extractDocPages(
  blob: Blob
): Promise<{ pageCount: number; pages: ExtractedPage[] }> {
  const arrayBuffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  // 如果文件实际是 ZIP (.docx 改名为 .doc)，直接交给 mammoth
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return extractDocxPages(blob);
  }

  // 检查是否 OLE2 复合文档头 (D0 CF 11 E0)
  const isOle2 =
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0;

  if (!isOle2) {
    throw new Error('无法识别该 .doc 文件格式（可能不是标准 Word 文档），建议另存为 .docx 或 PDF 后导入');
  }

  const cfb = CFB.read(bytes, { type: 'array' });
  const wordEntry = CFB.find(cfb, 'WordDocument');
  if (!wordEntry || !wordEntry.content) {
    throw new Error('该 .doc 文件缺少 WordDocument 内容流');
  }
  const wordData = wordEntry.content instanceof Uint8Array
    ? wordEntry.content
    : new Uint8Array(wordEntry.content as number[]);

  if (wordData.length < 0x01aa) {
    throw new Error('该 .doc 文件结构不完整');
  }

  const flags = readU16LE(wordData, 0x0a);
  if ((flags & 0x0100) !== 0) {
    throw new Error('该 .doc 文件已加密/有密码保护，请先取消密码后导入');
  }

  const useTable1 = (flags & 0x0200) !== 0;
  const tableName = useTable1 ? '1Table' : '0Table';
  const tableEntry = CFB.find(cfb, tableName) || CFB.find(cfb, useTable1 ? '0Table' : '1Table');
  if (!tableEntry || !tableEntry.content) {
    throw new Error(`该 .doc 文件缺少 ${tableName} 索引流`);
  }
  const tableData = tableEntry.content instanceof Uint8Array
    ? tableEntry.content
    : new Uint8Array(tableEntry.content as number[]);

  const fcClx = readU32LE(wordData, 0x01a2);
  const lcbClx = readU32LE(wordData, 0x01a6);
  if (fcClx === 0 || lcbClx === 0 || fcClx + lcbClx > tableData.length) {
    throw new Error('未能读取 .doc 文本索引表，建议另存为 .docx 或 PDF 后导入');
  }

  const clx = tableData.subarray(fcClx, fcClx + lcbClx);
  let pos = 0;
  let plcfPcd: Uint8Array | null = null;

  while (pos < clx.length) {
    const clxt = clx[pos];
    if (clxt === 0x01) {
      if (pos + 3 > clx.length) break;
      const cbGrpprl = readU16LE(clx, pos + 1);
      pos += 3 + cbGrpprl;
    } else if (clxt === 0x02) {
      if (pos + 5 > clx.length) break;
      const lcb = readU32LE(clx, pos + 1);
      const start = pos + 5;
      if (start + lcb <= clx.length) {
        plcfPcd = clx.subarray(start, start + lcb);
      }
      break;
    } else {
      break;
    }
  }

  if (!plcfPcd || plcfPcd.length < 16) {
    throw new Error('未能解析 .doc 文本片段表，建议另存为 .docx 或 PDF 后导入');
  }

  const pieceCount = Math.floor((plcfPcd.length - 4) / 12);
  const chunks: string[] = [];

  for (let i = 0; i < pieceCount; i++) {
    const cpStart = readU32LE(plcfPcd, i * 4);
    const cpEnd = readU32LE(plcfPcd, (i + 1) * 4);
    const charCount = cpEnd - cpStart;
    if (charCount <= 0) continue;

    const pcdOffset = (pieceCount + 1) * 4 + i * 8;
    if (pcdOffset + 8 > plcfPcd.length) break;

    const fcRaw = readU32LE(plcfPcd, pcdOffset + 2);
    const isCompressed = (fcRaw & 0x40000000) !== 0;

    if (isCompressed) {
      const byteOffset = (fcRaw & 0x3fffffff) >>> 1;
      const byteEnd = Math.min(wordData.length, byteOffset + charCount);
      if (byteOffset < wordData.length) {
        chunks.push(decodeCompressedAnsi(wordData.subarray(byteOffset, byteEnd)));
      }
    } else {
      const byteOffset = fcRaw & 0x3fffffff;
      const byteEnd = Math.min(wordData.length, byteOffset + charCount * 2);
      if (byteOffset < wordData.length) {
        chunks.push(decodeUtf16LE(wordData.subarray(byteOffset, byteEnd)));
      }
    }
  }

  const cleaned = cleanWordText(chunks.join(''));
  if (cleaned.length < 10) {
    throw new Error('未能从该 .doc 文档中提取到有效文字内容');
  }

  return splitIntoVirtualPages(cleaned);
}
