import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOverrides, recordKey } from '../src/lib/overrides.js';
import { linkRefunds } from '../src/lib/refunds.js';
import { computeTotals, categoryRows, DEFAULT_SCOPE } from '../src/lib/stats.js';

const rec = (overrides = {}) => ({
  id: 'x',
  source: 'wechat',
  time: new Date('2026-09-12T10:00:00'),
  direction: 'expense',
  amount: 100,
  category: '其他',
  counterparty: '某店',
  item: '',
  method: '',
  status: '',
  isRefund: false,
  voided: false,
  raw: {},
  ...overrides,
});

test('按笔排除后不再计入支出，原数组不被修改', () => {
  const input = [rec({ id: 'e1', amount: 100 }), rec({ id: 'e2', amount: 30 })];
  const out = applyOverrides(input, { [recordKey(input[0])]: { exclude: true } });

  assert.equal(out[0].excludedFromSpend, true);
  assert.equal(input[0].excludedFromSpend, undefined);
  assert.equal(computeTotals(out, DEFAULT_SCOPE).expense, 30);
});

test('按笔改分类会同时进入分类统计', () => {
  const input = [rec({ id: 'e1', amount: 100, category: '其他' })];
  const out = applyOverrides(input, { [recordKey(input[0])]: { category: '餐饮' } });
  const rows = categoryRows(out, DEFAULT_SCOPE);
  assert.equal(rows.find((row) => row.name === '餐饮饮食').amount, 100);
});

test('标签会保留，方便后续按“公司垫付/还朋友”汇总', () => {
  const input = [rec({ id: 'e1', amount: 100 })];
  const out = applyOverrides(input, { [recordKey(input[0])]: { tags: ['公司垫付'] } });
  assert.deepEqual(out[0].tags, ['公司垫付']);
  assert.equal(computeTotals(out, DEFAULT_SCOPE).expense, 100);
});

test('备注会写入记录，供导出和详情使用', () => {
  const input = [rec({ id: 'e1' })];
  const out = applyOverrides(input, { [recordKey(input[0])]: { note: '客户现场打车' } });
  assert.equal(out[0].note, '客户现场打车');
});

// 关闭退款冲减时，退款是否计收入看原单分类；改原单分类必须同步已配对退款的 refundOfCategory，
// 否则转账改成消费后会出现「支出算、退款不算」的幽灵净额。
test('转账红包改为餐饮后，配对退款的 refundOfCategory 跟着更新，支出与退款收入对得上', () => {
  const input = linkRefunds([
    rec({ id: 'pay', amount: 100, category: '转账红包', counterparty: '张三' }),
    rec({ id: 'back', amount: 100, direction: 'income', category: '退款', counterparty: '张三', isRefund: true }),
  ]);
  assert.equal(input[1].refundOfId, 'pay');

  const scope = { transfers: 'none', refundsOffset: false };
  const out = applyOverrides(input, { [recordKey(input[0])]: { category: '餐饮' } });
  const totals = computeTotals(out, scope);

  assert.equal(out[1].refundOfCategory, '餐饮饮食');
  assert.equal(totals.expense, 100);
  assert.equal(totals.income, 100);
  assert.equal(totals.balance, 0);
  // 不修改入参：原数组里的退款行仍是旧分类
  assert.equal(input[1].refundOfCategory, '转账红包');
});

test('餐饮改为转账红包后，原单不计支出、配对退款也不计收入', () => {
  const input = linkRefunds([
    rec({ id: 'pay', amount: 100, category: '餐饮', counterparty: '某店' }),
    rec({ id: 'back', amount: 100, direction: 'income', category: '退款', counterparty: '某店', isRefund: true }),
  ]);
  assert.equal(input[1].refundOfId, 'pay');

  const scope = { transfers: 'none', refundsOffset: false };
  const out = applyOverrides(input, { [recordKey(input[0])]: { category: '转账红包' } });
  const totals = computeTotals(out, scope);

  assert.equal(out[1].refundOfCategory, '资金流转');
  assert.equal(totals.expense, 0);
  assert.equal(totals.income, 0);
  assert.equal(totals.balance, 0);
});