import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyRows, dailyCategoryRows, monthlyRows } from '../src/lib/stats.js';

const rec = (time, amount) => ({
  id: `${time}|${amount}`,
  source: 'wechat',
  time: new Date(time),
  direction: 'expense',
  amount,
  category: '餐饮',
  counterparty: '店',
  item: '',
  method: '',
  status: '',
  isRefund: false,
  voided: false,
  raw: {},
});

test('日表按自然日补零，7 日均线不会跳过没花钱的日子', () => {
  const rows = dailyRows([rec('2026-01-01T10:00:00', 10), rec('2026-01-03T10:00:00', 20)]);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((row) => row.date), ['2026-01-01', '2026-01-02', '2026-01-03']);
  assert.equal(rows[1].expense, 0);
  assert.equal(rows[2].ma7, 10);
});

test('每日分类结构也按自然日补零', () => {
  const rows = dailyCategoryRows([rec('2026-01-01T10:00:00', 10), rec('2026-01-03T10:00:00', 20)]);
  assert.equal(rows.length, 3);
  assert.equal(rows[1].total, 0);
  assert.deepEqual(rows[1].parts, {});
});

test('不完整月会打标，完整月不会', () => {
  const partial = monthlyRows([
    rec('2026-01-01T10:00:00', 10),
    rec('2026-01-15T10:00:00', 20),
  ]);
  assert.equal(partial[0].partial, true);
  assert.equal(partial[0].throughDay, 15);
  assert.equal(partial[0].daysInMonth, 31);

  const full = monthlyRows([
    rec('2026-02-01T10:00:00', 10),
    rec('2026-02-28T10:00:00', 20),
  ]);
  assert.equal(full[0].partial, false);
  assert.equal(full[0].throughDay, 28);
});