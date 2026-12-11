import test from 'node:test';
import assert from 'node:assert/strict';
import { bucketOf, buildHomeSummary, buildTodos } from '../src/lib/home.js';

const rec = (overrides = {}) => ({
  id: 'x',
  source: 'wechat',
  time: new Date('2026-11-01T10:00:00'),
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

const scope = { transfers: 'none', refundsOffset: true };

test('标签优先，分类兜底：房租/给家人/生活三桶', () => {
  assert.equal(bucketOf(rec({ category: '居住' })), 'rent');
  assert.equal(bucketOf(rec({ category: '人情往来' })), 'family');
  assert.equal(bucketOf(rec({ category: '其他', tags: ['房租'] })), 'rent');
  assert.equal(bucketOf(rec({ category: '居住', tags: ['给家人'] })), 'family');
  assert.equal(bucketOf(rec({ category: '餐饮' })), 'living');
});

test('排除的记录不进入生活消费，但计入 excludedCount', () => {
  const rows = [
    rec({ id: 'a', amount: 100, category: '餐饮' }),
    rec({ id: 'b', amount: 50, category: '居住', tags: ['房租'] }),
    rec({ id: 'c', amount: 30, category: '人情往来', tags: ['给家人'] }),
    rec({ id: 'd', amount: 20, category: '其他', excludedFromSpend: true }),
  ];
  const summary = buildHomeSummary(rows, scope);
  assert.equal(summary.living, 100);
  assert.equal(summary.rent, 50);
  assert.equal(summary.family, 30);
  assert.equal(summary.totalExpense, 180);
  assert.equal(summary.excludedCount, 1);
});

test('未 link 的原始记录：已配对退款冲减支出且不再进待办', () => {
  const rows = [
    rec({ id: 'e1', amount: 100, category: '餐饮', counterparty: '某店', time: new Date('2026-11-01T10:00:00') }),
    rec({
      id: 'r1',
      amount: 100,
      category: '退款',
      direction: 'income',
      isRefund: true,
      counterparty: '某店',
      time: new Date('2026-11-01T10:00:00'),
    }),
  ];

  const summary = buildHomeSummary(rows, scope);
  assert.equal(summary.totalExpense, 0);
  assert.equal(summary.living, 0);

  const todos = buildTodos(rows, scope, {});
  assert.equal(todos.find((item) => item.key === 'refund-unmatched'), undefined);

  // 入参数组不应被原地修改
  assert.equal(rows[0].refundedAmount, undefined);
  assert.equal(rows[1].refundMatched, undefined);
});

test('overlap 缺省 matchedAmount 时金额兜底为 0', () => {
  const todos = buildTodos([], scope, { overlap: { matchedCount: 2 } });
  const overlap = todos.find((item) => item.key === 'overlap');
  assert.equal(overlap.count, 2);
  assert.equal(overlap.amount, 0);
});

test('待办：未分类、退款未配对、转账待确认、重叠、余额断点', () => {
  const rows = [
    rec({ id: 'u', amount: 20, category: '其他' }),
    // 对方与该组支出都不同，保证这笔退款确实无单可配（自动配对兜底后仍应留在待办里）
    rec({ id: 'r', amount: 30, isRefund: true, direction: 'income', category: '退款', counterparty: '某航司', refundMatched: false }),
    rec({ id: 't', amount: 300, category: '转账红包' }),
    rec({ id: 'm', amount: 100, category: '转账红包', tags: ['给家人'] }),
  ];
  const todos = buildTodos(rows, scope, {
    overlap: { matchedCount: 2, matchedAmount: 120 },
    audit: { breaks: [{ date: new Date() }] },
  });
  assert.equal(todos.find((item) => item.key === 'unclassified').count, 1);
  // 点进去的明细要排除已设「不计入」的其他记录，口径和待办条数一致
  assert.deepEqual(todos.find((item) => item.key === 'unclassified').action.filters, { category: '其他', exclude: 'no' });
  assert.equal(todos.find((item) => item.key === 'refund-unmatched').amount, 30);
  assert.equal(todos.find((item) => item.key === 'transfer-pending').count, 1);
  assert.equal(todos.find((item) => item.key === 'overlap').count, 2);
  assert.equal(todos.find((item) => item.key === 'bank-breaks').count, 1);
});