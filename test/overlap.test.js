import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFile } from '../src/lib/detect.js';
import { normalizeTable, mergeRecords } from '../src/lib/normalize.js';
import { matchLedgerOverlap } from '../src/lib/overlap.js';
import { ALIPAY_CSV, CMB_PDF, WECHAT_XLSX, loadFile, round2, skipUnless } from './helpers.js';

const toBuf = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

const rec = (overrides) => ({
  id: 'x',
  source: 'wechat',
  time: new Date('2026-09-12T10:00:00'),
  direction: 'expense',
  amount: 30,
  category: '餐饮',
  counterparty: '店',
  item: '',
  method: '',
  status: '',
  isRefund: false,
  voided: false,
  raw: {},
  ...overrides,
});

test('同额同日的银行借记与钱包消费配成一对', () => {
  const result = matchLedgerOverlap(
    [rec({ id: 'w1', amount: 30, counterparty: '好味面馆' })],
    [rec({ id: 'b1', source: 'cmb', amount: 30, counterparty: '好味面馆' })],
  );
  assert.equal(result.pairs.length, 1);
  assert.equal(result.matchedAmount, 30);
  assert.equal(result.pairs[0].wallet.id, 'w1');
  assert.equal(result.pairs[0].bank.id, 'b1');
});

test('金额不同或超出时间窗不配对', () => {
  const result = matchLedgerOverlap(
    [rec({ id: 'w1', amount: 30, time: new Date('2026-09-12T10:00:00') })],
    [rec({ id: 'b1', source: 'cmb', amount: 31, time: new Date('2026-09-12T10:00:00') })],
  );
  assert.equal(result.pairs.length, 0);

  const late = matchLedgerOverlap(
    [rec({ id: 'w1', amount: 30, time: new Date('2026-09-12T10:00:00') })],
    [rec({ id: 'b1', source: 'cmb', amount: 30, time: new Date('2026-09-16T10:00:00') })],
  );
  assert.equal(late.pairs.length, 0);
});

test('真实账单：银行支出可粗配到钱包同额消费', { skip: skipUnless(WECHAT_XLSX, ALIPAY_CSV, CMB_PDF) }, async () => {
  const w = loadFile(WECHAT_XLSX);
  const a = loadFile(ALIPAY_CSV);
  const c = loadFile(CMB_PDF);
  const wx = await parseFile(w.name, toBuf(w.bytes)).then((r) => normalizeTable(r.kind, r.table));
  const al = await parseFile(a.name, toBuf(a.bytes)).then((r) => normalizeTable(r.kind, r.table));
  const bank = await parseFile(c.name, toBuf(c.bytes));
  const wallet = mergeRecords([wx, al]).records;

  const result = matchLedgerOverlap(wallet, bank.records);
  assert.equal(result.pairs.length, 34);
  assert.equal(round2(result.matchedAmount), 6443.1);
});