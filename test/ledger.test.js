import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFile } from '../src/lib/detect.js';
import { ledgerOf } from '../src/lib/sources.js';
import { DEFAULT_SCOPE, balanceRows, balanceSpan, computeTotals, topRecords } from '../src/lib/stats.js';
import { CMB_PDF, loadFile, skipUnless } from './helpers.js';

const at = (text) => new Date(text);

function rec(overrides) {
  return {
    id: overrides.id || 'x',
    source: 'wechat',
    time: at('2026-07-10T12:00:00'),
    direction: 'expense',
    amount: 10,
    category: '其他',
    counterparty: '',
    item: '',
    method: '',
    status: '',
    isRefund: false,
    voided: false,
    raw: {},
    ...overrides,
  };
}

const bank = (overrides) =>
  rec({ source: 'cmb', method: '储蓄卡(1234)', timeKnown: false, ...overrides });

test('账本归属：微信/支付宝算钱包，招行算银行卡', () => {
  assert.equal(ledgerOf(rec({ source: 'wechat' })), 'wallet');
  assert.equal(ledgerOf(rec({ source: 'alipay' })), 'wallet');
  assert.equal(ledgerOf(bank({})), 'bank');
});

test('联机余额按天取当天最后一笔，并按时间升序', () => {
  const rows = balanceRows([
    bank({ id: 'c', time: at('2026-07-02T12:00:00'), raw: { balance: 900 } }),
    bank({ id: 'a', time: at('2026-07-01T12:00:00'), raw: { balance: 1000 } }),
    bank({ id: 'b', time: at('2026-07-01T18:00:00'), raw: { balance: 950 } }),
  ]);

  assert.deepEqual(rows, [
    { date: '2026-07-01', balance: 950 },
    { date: '2026-07-02', balance: 900 },
  ]);
});

test('同一时刻没有 seq 时取数组最后一笔余额', () => {
  const rows = balanceRows([
    bank({ id: 'a', time: at('2026-07-01T12:00:00'), raw: { balance: 1000 } }),
    bank({ id: 'b', time: at('2026-07-01T12:00:00'), raw: { balance: 900 } }),
  ]);
  assert.equal(rows[0].balance, 900);
});

test('多张银行卡的余额按天相加，当天没交易就沿用上次余额', () => {
  const rows = balanceRows([
    bank({ id: 'a', source: 'ccb', time: at('2026-07-01T12:00:00'), raw: { balance: 100 } }),
    bank({ id: 'b', source: 'boc', time: at('2026-07-02T09:00:00'), raw: { balance: 50 } }),
    bank({ id: 'c', source: 'ccb', time: at('2026-07-03T12:00:00'), raw: { balance: 90 } }),
  ]);
  assert.deepEqual(rows, [
    { date: '2026-07-01', balance: 100 },
    { date: '2026-07-02', balance: 150 },
    { date: '2026-07-03', balance: 140 },
  ]);
});

test('区间结余：期初还原第一天已发生的交易，期末取最后一天收盘', () => {
  const span = balanceSpan([
    bank({ id: 'a', time: at('2026-07-01T09:00:00'), direction: 'income', amount: 50, raw: { balance: 1050, seq: 1 } }),
    bank({ id: 'b', time: at('2026-07-01T18:00:00'), direction: 'expense', amount: 30, raw: { balance: 1020, seq: 2 } }),
    bank({ id: 'c', time: at('2026-07-03T12:00:00'), direction: 'expense', amount: 20, raw: { balance: 1000, seq: 3 } }),
  ]);
  // 期初 = 第一天收盘 1020 - 当天净额（+50 -30）= 1000
  assert.equal(span.start, 1000);
  assert.equal(span.end, 1000);
  assert.equal(span.change, 0);
  assert.equal(span.startDate, '2026-07-01');
  assert.equal(span.endDate, '2026-07-03');
});

test('区间的期初和期末按每张卡分别还原再相加', () => {
  const span = balanceSpan([
    bank({ id: 'a', source: 'ccb', time: at('2026-07-01T09:00:00'), direction: 'expense', amount: 100, raw: { balance: 900 } }),
    bank({ id: 'b', source: 'boc', time: at('2026-07-02T09:00:00'), direction: 'income', amount: 50, raw: { balance: 550 } }),
    bank({ id: 'c', source: 'ccb', time: at('2026-07-03T09:00:00'), direction: 'expense', amount: 50, raw: { balance: 850 } }),
    bank({ id: 'd', source: 'boc', time: at('2026-07-04T09:00:00'), direction: 'income', amount: 25, raw: { balance: 575 } }),
  ]);
  // 建行 1000 → 850，中行 500 → 575
  assert.equal(span.start, 1500);
  assert.equal(span.end, 1425);
  assert.equal(span.change, -75);
  assert.equal(span.startDate, '2026-07-01');
  assert.equal(span.endDate, '2026-07-04');
});

test('没有联机余额时不给区间结余', () => {
  assert.equal(balanceSpan([rec({ source: 'wechat', raw: {} })]), null);
});

test('区间内没交易的卡，期初和期末沿用区间前最后一笔余额', () => {
  const all = [
    bank({ id: 'a', source: 'cmb', time: at('2026-06-01T12:00:00'), direction: 'expense', amount: 10, raw: { balance: 500 } }),
    bank({ id: 'b', source: 'ccb', time: at('2026-07-02T12:00:00'), direction: 'expense', amount: 10, raw: { balance: 900 } }),
    bank({ id: 'c', source: 'ccb', time: at('2026-07-03T12:00:00'), direction: 'income', amount: 10, raw: { balance: 910 } }),
  ];
  // 只看 7 月：招行 6 月的 500 块还在卡里，不能从合计里消失
  const span = balanceSpan([all[1], all[2]], all);
  assert.equal(span.start, 500 + 910);
  assert.equal(span.end, 500 + 910);
  assert.equal(span.change, 0);
});

test('区间之后的交易不能挪动期末，没交易的卡只用区间前的余额', () => {
  const all = [
    bank({ id: 'a', source: 'ccb', time: at('2026-06-01T12:00:00'), direction: 'expense', amount: 10, raw: { balance: 500 } }),
    bank({ id: 'b', source: 'ccb', time: at('2026-07-02T12:00:00'), direction: 'income', amount: 20, raw: { balance: 520 } }),
    bank({ id: 'c', source: 'ccb', time: at('2026-08-01T12:00:00'), direction: 'expense', amount: 30, raw: { balance: 490 } }),
    bank({ id: 'd', source: 'cmb', time: at('2026-06-15T12:00:00'), direction: 'expense', amount: 5, raw: { balance: 300 } }),
    bank({ id: 'e', source: 'cmb', time: at('2026-08-10T12:00:00'), direction: 'income', amount: 100, raw: { balance: 400 } }),
  ];
  // 只看 7 月：建行 500 → 520，招行 6 月的 300 要算进来；8 月的 490 / 400 不能算
  const july = all.filter((item) => item.time.getMonth() === 6);
  const span = balanceSpan(july, all);
  assert.equal(span.start, 800);
  assert.equal(span.end, 820);
  assert.equal(span.change, 20);
  assert.equal(span.startDate, '2026-07-02');
  assert.equal(span.endDate, '2026-07-02');
});

test('没有联机余额的记录不画进曲线', () => {
  const rows = balanceRows([
    rec({ source: 'wechat', raw: {} }),
    bank({ id: 'a', raw: { balance: 1000 } }),
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].balance, 1000);
});

test('大额收支 Top N：收入和支出分开取，转账默认不计', () => {
  const rows = topRecords(
    [
      bank({ id: 'e1', amount: 5000 }),
      bank({ id: 'e2', amount: 300 }),
      bank({ id: 'i1', direction: 'income', amount: 4542.5, category: '其他' }),
      bank({ id: 'i2', direction: 'income', amount: 1.42, category: '其他' }),
      bank({ id: 't1', amount: 800, category: '转账红包' }),
      bank({ id: 'r1', direction: 'income', amount: 999, isRefund: true, category: '退款' }),
    ],
    DEFAULT_SCOPE,
    1,
  );

  assert.deepEqual(rows.expense.map((item) => item.id), ['e1']);
  assert.deepEqual(rows.income.map((item) => item.id), ['i1']);
});

test('两本账各算各的：同一笔消费在两边都计入本账合计', () => {
  const wechat = [rec({ source: 'wechat', amount: 30 })];
  const cmb = [bank({ amount: 30, raw: { balance: 1000 } })];

  assert.equal(computeTotals(wechat, DEFAULT_SCOPE).expense, 30);
  assert.equal(computeTotals(cmb, DEFAULT_SCOPE).expense, 30);
});

test('真实招行流水：194 笔全归银行卡，余额曲线 95 个点', { skip: skipUnless(CMB_PDF) }, async () => {
  const file = loadFile(CMB_PDF);
  const buf = file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength);
  const parsed = await parseFile(file.name, buf);

  assert.equal(parsed.records.length, 194);
  assert.ok(parsed.records.every((item) => ledgerOf(item) === 'bank'));

  const rows = balanceRows(parsed.records);
  assert.equal(rows.length, 95);
  assert.equal(rows[0].date, '2025-12-04');
  assert.equal(rows[0].balance, 9717.61);
  assert.equal(rows.at(-1).date, '2026-09-29');
  assert.equal(rows.at(-1).balance, 267.49);
});