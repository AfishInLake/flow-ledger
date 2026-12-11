import test from 'node:test';
import assert from 'node:assert/strict';
import { ALIPAY_CSV, WECHAT_XLSX, loadFile, skipUnless } from './helpers.js';

test('真实账单文件可读取', { skip: skipUnless(WECHAT_XLSX, ALIPAY_CSV) }, () => {
  assert.ok(loadFile(WECHAT_XLSX).bytes.byteLength > 10000);
  assert.ok(loadFile(ALIPAY_CSV).bytes.byteLength > 10000);
});