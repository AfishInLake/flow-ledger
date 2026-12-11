import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFile } from '../src/lib/detect.js';
import { normalizeTable, mergeRecords } from '../src/lib/normalize.js';
import { DEFAULT_SCOPE, computeTotals, monthlyRows, categoryRows, filterRecords, methodRows, weekdayRows, dailyCategoryRows, amountBucketRows, hourRows } from '../src/lib/stats.js';
import { ALIPAY_CSV, WECHAT_XLSX, loadFile, round2, skipUnless } from './helpers.js';

const needsSamples = { skip: skipUnless(WECHAT_XLSX, ALIPAY_CSV) };

const toBuf = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
let cache;

async function all() {
  if (cache) return cache;
  const w = loadFile(WECHAT_XLSX);
  const a = loadFile(ALIPAY_CSV);
  const wx = await parseFile(w.name, toBuf(w.bytes)).then((r) => normalizeTable(r.kind, r.table));
  const al = await parseFile(a.name, toBuf(a.bytes)).then((r) => normalizeTable(r.kind, r.table));
  cache = { wx: wx.records, al: al.records, merged: mergeRecords([wx, al]).records };
  return cache;
}

test('默认口径：退款按原单净额、转账全部不计', needsSamples, async () => {
  const { merged } = await all();
  const t = computeTotals(merged, DEFAULT_SCOPE);
  assert.equal(t.expense, 25905.22);
  assert.equal(t.income, 508);
  assert.equal(t.balance, -25397.22);
  assert.equal(t.neutralExpense, 5756.4);
  assert.equal(t.neutralIncome, 1813.83);
  assert.equal(t.refundExcluded, 2639.69);
  assert.equal(t.refund, 2778.31);
  assert.equal(t.refundMatched, 2778.31);
  assert.equal(t.refundUnmatched, 0);
});

test('口径开关：仅计入收入 / 全部计入 / 不剔除退款', needsSamples, async () => {
  const { merged } = await all();
  const inc = computeTotals(merged, { transfers: 'income', refundsOffset: true });
  assert.equal(inc.expense, 25905.22);
  assert.equal(inc.income, 2321.83);
  const allIn = computeTotals(merged, { transfers: 'all', refundsOffset: true });
  assert.equal(allIn.expense, 31661.62);
  assert.equal(allIn.income, 2321.83);
  const withRefund = computeTotals(merged, { transfers: 'none', refundsOffset: false });
  assert.equal(withRefund.expense, 26183.53);
  assert.equal(withRefund.income, 786.31);
  assert.equal(withRefund.balance, -25397.22);
});

test('月度与分类聚合', needsSamples, async () => {
  const { merged } = await all();
  const months = monthlyRows(merged, DEFAULT_SCOPE);
  assert.deepEqual(
    months.map((m) => [m.month, m.expense]),
    [
      ['2026-07', 4902.39],
      ['2026-08', 3694.53],
      ['2026-09', 7550.43],
      ['2026-10', 5386.45],
      ['2026-11', 4371.42],
    ],
  );
  const cats = categoryRows(merged, DEFAULT_SCOPE);
  assert.deepEqual(
    cats.slice(0, 3).map((c) => [c.name, c.amount]),
    [
      ['居住', 11951.82],
      ['餐饮饮食', 4320.72],
      ['购物', 3193.51],
    ],
  );
  assert.equal(round2(cats.reduce((s, c) => s + c.amount, 0)), 25905.22);
});

test('明细筛选', needsSamples, async () => {
  const { merged } = await all();
  const hit = filterRecords(merged, { keyword: '房东', category: '居住' });
  assert.equal(hit.length, 5);
  const range = filterRecords(merged, { from: '2026-09-01', to: '2026-09-30' });
  assert.ok(range.length > 0);
  assert.ok(range.every((r) => r.time.getMonth() === 8));
});

test('表格统计：占比、笔数、星期维度与总额对得上', needsSamples, async () => {
  const { merged } = await all();
  const months = monthlyRows(merged, DEFAULT_SCOPE);
  assert.ok(months.every((m) => m.count > 0));
  assert.equal(round2(months.reduce((s, m) => s + m.share, 0)), 1);
  assert.equal(round2(months.reduce((s, m) => s + m.expense, 0)), 25905.22);

  const methods = methodRows(merged, DEFAULT_SCOPE);
  assert.equal(round2(methods.reduce((s, m) => s + m.amount, 0)), 25905.22);
  assert.equal(round2(methods.reduce((s, m) => s + m.share, 0)), 1);

  const days = weekdayRows(merged, DEFAULT_SCOPE);
  assert.deepEqual(
    days.map((d) => d.name),
    ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
  );
  assert.equal(round2(days.reduce((s, d) => s + d.amount, 0)), 25905.22);
  assert.equal(round2(days.reduce((s, d) => s + d.share, 0)), 1);
  // 月表与星期表统计的是同一批支出，笔数应该一致
  assert.equal(
    days.reduce((s, d) => s + d.count, 0),
    months.reduce((s, m) => s + m.count, 0),
  );
  assert.ok(days.every((d) => d.count > 0 && d.avg > 0));
});

test('每日分类结构：各分类相加等于当天合计，日期升序', needsSamples, async () => {
  const { merged } = await all();
  const rows = dailyCategoryRows(merged, DEFAULT_SCOPE);
  assert.ok(rows.length > 0);
  assert.equal(round2(rows.reduce((s, row) => s + row.total, 0)), 25905.22);
  for (const row of rows) {
    const sum = Object.values(row.parts).reduce((s, value) => s + value, 0);
    assert.equal(round2(sum), row.total);
  }
  const dates = rows.map((row) => row.date);
  assert.deepEqual(dates, [...dates].sort((a, b) => a.localeCompare(b)));
});

test('单笔金额分布：六档相加等于总支出，占比之和为 1', needsSamples, async () => {
  const { merged } = await all();
  const totals = computeTotals(merged, DEFAULT_SCOPE);
  const expenseCount = monthlyRows(merged, DEFAULT_SCOPE).reduce((s, m) => s + m.count, 0);
  const buckets = amountBucketRows(merged, DEFAULT_SCOPE);
  assert.equal(buckets.length, 6);
  assert.deepEqual(
    buckets.map((b) => b.name),
    ['20 元以下', '20–50 元', '50–100 元', '100–300 元', '300–1000 元', '1000 元以上'],
  );
  assert.equal(round2(buckets.reduce((s, b) => s + b.amount, 0)), totals.expense);
  assert.equal(buckets.reduce((s, b) => s + b.count, 0), expenseCount);
  assert.equal(round2(buckets.reduce((s, b) => s + b.share, 0)), 1);
  assert.equal(round2(buckets.reduce((s, b) => s + b.countShare, 0)), 1);
  assert.ok(buckets.every((b) => b.count > 0));
});

test('时段分布：只统计带时间戳的流水，金额笔数与支出对得上', needsSamples, async () => {
  const { merged } = await all();
  const totals = computeTotals(merged, DEFAULT_SCOPE);
  const expenseCount = monthlyRows(merged, DEFAULT_SCOPE).reduce((s, m) => s + m.count, 0);
  const hours = hourRows(merged, DEFAULT_SCOPE);
  assert.equal(hours.length, 7);
  assert.equal(round2(hours.reduce((s, h) => s + h.amount, 0)), totals.expense);
  assert.equal(hours.reduce((s, h) => s + h.count, 0), expenseCount);
  assert.ok(hours.every((h) => h.count > 0 && h.share >= 0));
});
const synth = (overrides = {}) => ({
  id: '1',
  source: 'wechat',
  time: new Date('2026-11-01T10:00:00'),
  direction: 'expense',
  amount: 21,
  category: '餐饮',
  counterparty: '某店',
  item: '面',
  method: '零钱',
  status: '支付成功',
  isRefund: false,
  voided: false,
  raw: {},
  ...overrides,
});

test('筛选：按标签、是否计入个人支出、未匹配退款过滤', () => {
  const rows = [
    synth({ id: 'a', tags: ['公司垫付'] }),
    synth({ id: 'b' }),
    synth({ id: 'c', excludedFromSpend: true }),
    synth({ id: 'd', isRefund: true, refundMatched: true, source: 'alipay', direction: 'income' }),
    synth({ id: 'e', isRefund: true, refundMatched: false, source: 'alipay', direction: 'income', amount: 9.9 }),
  ];
  assert.deepEqual(filterRecords(rows, { tags: '公司垫付' }).map((r) => r.id), ['a']);
  assert.deepEqual(filterRecords(rows, { exclude: 'yes' }).map((r) => r.id), ['c']);
  assert.deepEqual(filterRecords(rows, { exclude: 'no' }).map((r) => r.id), ['a', 'b', 'd', 'e']);
  assert.deepEqual(filterRecords(rows, { refundUnmatched: true }).map((r) => r.id), ['e']);
  assert.equal(filterRecords(rows, {}).length, 5);
});

test('关键词搜索包含标签和备注', () => {
  const rows = [
    synth({ id: 'a', tags: ['公司垫付'] }),
    synth({ id: 'b', note: '客户现场打车' }),
    synth({ id: 'c' }),
  ];
  assert.deepEqual(filterRecords(rows, { keyword: '公司垫付' }).map((r) => r.id), ['a']);
  assert.deepEqual(filterRecords(rows, { keyword: '客户现场' }).map((r) => r.id), ['b']);
  assert.deepEqual(filterRecords(rows, { keyword: '  ' }).map((r) => r.id), ['a', 'b', 'c']);
});

test('转账口径：转出算支出时，转出计入支出、转入不当收入', () => {
  const rows = [
    synth({ id: 'out', direction: 'expense', amount: 2000, category: '资金流转', categoryId: 'money' }),
    synth({ id: 'back', direction: 'income', amount: 500, category: '资金流转', categoryId: 'money' }),
  ];
  const t = computeTotals(rows, { transfers: 'expense', refundsOffset: true });
  assert.equal(t.expense, 2000);
  assert.equal(t.income, 0);
  assert.equal(t.balance, -2000);

  const none = computeTotals(rows, { transfers: 'none', refundsOffset: true });
  assert.equal(none.expense, 0);
  assert.equal(none.income, 0);

  const all = computeTotals(rows, { transfers: 'all', refundsOffset: true });
  assert.equal(all.expense, 2000);
  assert.equal(all.income, 500);
});
