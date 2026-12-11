import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFile } from '../src/lib/detect.js';
import { normalizeTable, mergeRecords } from '../src/lib/normalize.js';
import { ALIPAY_CSV, WECHAT_XLSX, loadFile, round2, skipUnless } from './helpers.js';

const needsSamples = { skip: skipUnless(WECHAT_XLSX, ALIPAY_CSV) };

const toBuf = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const sum = (rs, dir) => round2(rs.filter((r) => r.direction === dir).reduce((s, r) => s + r.amount, 0));

async function loadBoth() {
  const w = loadFile(WECHAT_XLSX);
  const a = loadFile(ALIPAY_CSV);
  const wx = await parseFile(w.name, toBuf(w.bytes)).then((r) => normalizeTable(r.kind, r.table));
  const al = await parseFile(a.name, toBuf(a.bytes)).then((r) => normalizeTable(r.kind, r.table));
  return { wx, al };
}

test('文件识别', needsSamples, async () => {
  const w = loadFile(WECHAT_XLSX);
  const a = loadFile(ALIPAY_CSV);
  assert.equal((await parseFile(w.name, toBuf(w.bytes))).kind, 'wechat');
  assert.equal((await parseFile(a.name, toBuf(a.bytes))).kind, 'alipay');
});

test('微信 284 笔，原始收支与头部摘要一致', needsSamples, async () => {
  const { wx } = await loadBoth();
  assert.equal(wx.records.length, 284);
  assert.equal(sum(wx.records, 'expense'), 26836.66);
  assert.equal(sum(wx.records, 'income'), 4762.41);
  assert.deepEqual(wx.meta.declared, { count: 284, income: 4762.41, expense: 26836.66, neutral: 0 });
  assert.equal(wx.records.filter((r) => r.isRefund).length, 4);
  assert.equal(round2(wx.records.filter((r) => r.isRefund).reduce((s, r) => s + r.amount, 0)), 2510.58);
  assert.equal(wx.records.filter((r) => r.voided).length, 4);
  const rent = wx.records.find((r) => r.counterparty.includes('26912房东'));
  assert.equal(rent.category, '居住');
  const mom = wx.records.find((r) => r.counterparty.startsWith('妈妈') && r.direction === 'expense');
  assert.equal(mom.category, '资金流转');
});

test('支付宝 282 笔，支出/退款/不计收支与头部一致', needsSamples, async () => {
  const { al } = await loadBoth();
  assert.equal(al.records.length, 282);
  assert.equal(sum(al.records, 'expense'), 7603.27);
  assert.equal(sum(al.records, 'income'), 70);
  assert.equal(sum(al.records, 'neutral'), 438.67);
  assert.equal(round2(al.records.filter((r) => r.isRefund).reduce((s, r) => s + r.amount, 0)), 267.73);
  assert.equal(al.records.filter((r) => r.voided).length, 7);
  assert.deepEqual(al.meta.declared, { count: 282, income: 70, expense: 7335.54, neutral: 438.67 });
});

test('合并去重按 来源+单号', needsSamples, async () => {
  const { wx, al } = await loadBoth();
  const merged = mergeRecords([wx, al, wx]);
  assert.equal(merged.records.length, 566);
  assert.equal(merged.duplicates, 284);
});