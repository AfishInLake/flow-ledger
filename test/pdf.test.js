import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readPdfPages } from '../src/lib/pdf.js';
import { BOC_PDF, BOC_PDF_PASSWORD, hasSample } from './helpers.js';

const toBuffer = () => {
  const bytes = readFileSync(BOC_PDF);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
};

// 加密 PDF 的流程是「先失败一次 → 用户输口令 → 重试」。
// pdf.js 会把 data 转移给 worker，封装层不复制的话，同一个 buffer 第二次打开只会报
// DataCloneError，UI 就永远等不到 PasswordException，也没法再弹口令框。
test('同一个 ArrayBuffer 先失败再输口令仍能打开', async (t) => {
  if (!hasSample(BOC_PDF) || !BOC_PDF_PASSWORD) {
    t.skip('未设置 BOC_PDF_PASSWORD 或缺少 samples/boc.pdf');
    return;
  }
  const buffer = toBuffer();
  await assert.rejects(
    readPdfPages(buffer),
    (err) => err.name === 'PasswordException',
    '无口令时应报 PasswordException',
  );
  const pages = await readPdfPages(buffer, BOC_PDF_PASSWORD);
  assert.equal(pages.length, 8);
});