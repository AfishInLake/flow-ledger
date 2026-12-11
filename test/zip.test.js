import test from 'node:test';
import assert from 'node:assert/strict';
import { readZip } from '../src/lib/zip.js';
import { WECHAT_XLSX, loadFile, skipUnless } from './helpers.js';

test('解出微信 xlsx 的全部条目', { skip: skipUnless(WECHAT_XLSX) }, async () => {
  const { bytes } = loadFile(WECHAT_XLSX);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const files = await readZip(buffer);
  assert.ok(files.has('xl/workbook.xml'));
  assert.ok(files.has('xl/sharedStrings.xml'));
  const sheet = new TextDecoder().decode(files.get('xl/worksheets/sheet1.xml'));
  assert.match(sheet, /<worksheet/);
});