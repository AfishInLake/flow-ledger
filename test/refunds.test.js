import test from 'node:test';
import assert from 'node:assert/strict';
import { linkRefunds } from '../src/lib/refunds.js';
import { normalizePairs, pairKeyOf } from '../src/lib/pairs.js';
import { computeTotals, monthlyRows, categoryRows, DEFAULT_SCOPE } from '../src/lib/stats.js';

const at = (text) => new Date(text);

function rec(overrides = {}) {
  return {
    id: overrides.id || 'x',
    source: 'wechat',
    time: at('2026-09-01T10:00:00'),
    direction: 'expense',
    amount: 100,
    category: '购物',
    counterparty: '某店',
    item: '',
    method: '零钱',
    status: '支付成功',
    isRefund: false,
    voided: false,
    raw: {},
    ...overrides,
  };
}

const expense = (overrides) => rec({ direction: 'expense', ...overrides });
const refund = (overrides) =>
  rec({ direction: 'income', isRefund: true, category: '退款', status: '已全额退款', ...overrides });

test('全额退款：原单净额归零，退款不计收入', () => {
  const records = linkRefunds([
    expense({ id: 'e1', amount: 100 }),
    refund({ id: 'r1', amount: 100 }),
  ]);
  const original = records.find((item) => item.id === 'e1');
  assert.equal(original.refundedAmount, 100);
  assert.equal(original.netAmount, 0);

  const totals = computeTotals(records, DEFAULT_SCOPE);
  assert.equal(totals.expense, 0);
  assert.equal(totals.income, 0);
  assert.equal(totals.refund, 100);
  assert.equal(totals.refundMatched, 100);
  assert.equal(totals.refundUnmatched, 0);
});

test('部分退款：按净额计入，退款仍不冲收入', () => {
  const records = linkRefunds([
    expense({ id: 'e1', amount: 100 }),
    refund({ id: 'r1', amount: 30, status: '已退款(¥30.00)' }),
  ]);
  assert.equal(records.find((item) => item.id === 'e1').netAmount, 70);

  const totals = computeTotals(records, DEFAULT_SCOPE);
  assert.equal(totals.expense, 70);
  assert.equal(totals.income, 0);
  assert.equal(totals.refundMatched, 30);
});

test('关闭退款冲减时：原单全额计入，退款计收入', () => {
  const records = linkRefunds([
    expense({ id: 'e1', amount: 100 }),
    refund({ id: 'r1', amount: 30 }),
  ]);
  const totals = computeTotals(records, { transfers: 'none', refundsOffset: false });
  assert.equal(totals.expense, 100);
  assert.equal(totals.income, 30);
});

test('关闭但没有退款行的订单始终不计支出', () => {
  const records = linkRefunds([expense({ id: 'e1', amount: 100, voided: true })]);
  assert.equal(computeTotals(records, DEFAULT_SCOPE).expense, 0);
  assert.equal(computeTotals(records, { transfers: 'none', refundsOffset: false }).expense, 0);
});

test('退款优先匹配同额原单，其次同日原单', () => {
  const records = linkRefunds([
    expense({ id: 'rent', time: at('2026-09-13T10:00:00'), amount: 331.5, counterparty: '中铁网络' }),
    expense({ id: 'ticket', time: at('2026-09-14T10:00:00'), amount: 380, counterparty: '中铁网络' }),
    refund({ id: 'r1', time: at('2026-09-14T10:00:00'), amount: 331.5, counterparty: '中铁网络' }),
  ]);
  assert.equal(records.find((item) => item.id === 'rent').refundedAmount, 331.5);
  assert.equal(records.find((item) => item.id === 'ticket').refundedAmount || 0, 0);
});

test('退款对方为空时，仍可按金额和日期找到已退款原单', () => {
  const records = linkRefunds([
    expense({
      id: 'mom',
      time: at('2026-10-15T10:00:00'),
      amount: 1500,
      counterparty: '妈妈',
      category: '转账红包',
      status: '已全额退款',
      voided: true,
    }),
    refund({ id: 'r1', time: at('2026-10-16T10:00:00'), amount: 1500, counterparty: '/', status: '已全额退款' }),
  ]);
  assert.equal(records.find((item) => item.id === 'mom').refundedAmount, 1500);
  assert.equal(records.find((item) => item.id === 'r1').refundOfId, 'mom');
});

test('多笔部分退款可以叠加到同一原单', () => {
  const records = linkRefunds([
    expense({ id: 'e1', amount: 100 }),
    refund({ id: 'r1', amount: 40 }),
    refund({ id: 'r2', amount: 60 }),
  ]);
  assert.equal(records.find((item) => item.id === 'e1').refundedAmount, 100);
  assert.equal(computeTotals(records, DEFAULT_SCOPE).refundMatched, 100);
});

test('银行退款冲减原支出', () => {
  const records = linkRefunds([
    expense({ id: 'b1', source: 'cmb', amount: 49.9, counterparty: '深圳市绿联科技股份有限公司', status: '' }),
    refund({
      id: 'b2',
      source: 'cmb',
      time: at('2026-09-05T10:00:00'),
      amount: 49.9,
      counterparty: '深圳市绿联科技股份有限公司',
      status: '',
    }),
  ]);
  const totals = computeTotals(records, DEFAULT_SCOPE);
  assert.equal(totals.expense, 0);
  assert.equal(totals.refundMatched, 49.9);
});

test('未匹配的退款单独统计，并作为现金收入计入', () => {
  const records = linkRefunds([refund({ id: 'r1', amount: 20, counterparty: '已注销商户' })]);
  const totals = computeTotals(records, DEFAULT_SCOPE);
  assert.equal(totals.expense, 0);
  assert.equal(totals.income, 20);
  assert.equal(totals.refundMatched, 0);
  assert.equal(totals.refundUnmatched, 20);
});

test('现金净流把方向为“不计收支”的退款也当流入', () => {
  const records = linkRefunds([
    expense({ id: 'e1', amount: 100 }),
    refund({ id: 'r1', amount: 100, direction: 'neutral' }),
  ]);
  const totals = computeTotals(records, DEFAULT_SCOPE);
  assert.equal(totals.cashFlow.income, 100);
  assert.equal(totals.cashFlow.expense, 100);
  assert.equal(totals.cashFlow.balance, 0);
});

test('转账退款不会因为关闭退款冲减而改变结余', () => {
  const records = linkRefunds([
    expense({ id: 'e1', amount: 100, category: '转账红包' }),
    refund({ id: 'r1', amount: 100, refundOfCategory: undefined }),
  ]);
  const off = computeTotals(records, { transfers: 'none', refundsOffset: false });
  assert.equal(off.expense, 0);
  assert.equal(off.income, 0);
  assert.equal(off.balance, 0);

  const all = computeTotals(records, { transfers: 'all', refundsOffset: false });
  assert.equal(all.expense, 100);
  assert.equal(all.income, 100);
  assert.equal(all.balance, 0);
});

test('退款按月归到原支出所在月份', () => {
  const records = linkRefunds([
    expense({ id: 'e1', time: at('2026-07-31T10:00:00'), amount: 100 }),
    refund({ id: 'r1', time: at('2026-08-05T10:00:00'), amount: 30 }),
  ]);
  const rows = monthlyRows(records, DEFAULT_SCOPE);
  assert.deepEqual(rows.map((row) => [row.month, row.expense]), [['2026-07', 70]]);
  const cats = categoryRows(records, DEFAULT_SCOPE);
  assert.equal(cats[0].amount, 70);
});

test('手动确认的退款配对：对方不同、跨来源也能强制配上', () => {
  const state = normalizePairs({
    v: 1,
    items: { [pairKeyOf('cmb:e1', 'wechat:r1')]: { status: 'confirmed', kind: 'refund' } },
  });
  const records = linkRefunds(
    [
      expense({ id: 'e1', source: 'cmb', amount: 100, counterparty: '招商银行' }),
      refund({ id: 'r1', source: 'wechat', amount: 100, counterparty: '某店' }),
    ],
    state,
  );
  assert.equal(records.find((item) => item.id === 'e1').refundedAmount, 100);
  assert.equal(records.find((item) => item.id === 'e1').netAmount, 0);
  assert.equal(records.find((item) => item.id === 'r1').refundOfId, 'e1');
  assert.equal(computeTotals(records, DEFAULT_SCOPE).expense, 0);
});

test('手动配对的金额超过原单时，净额归零不出现负数', () => {
  const state = normalizePairs({
    v: 1,
    items: { [pairKeyOf('cmb:e1', 'cmb:r1')]: { status: 'confirmed', kind: 'refund' } },
  });
  const records = linkRefunds(
    [expense({ id: 'e1', source: 'cmb', amount: 100 }), refund({ id: 'r1', source: 'cmb', amount: 150 })],
    state,
  );
  assert.equal(records.find((item) => item.id === 'e1').netAmount, 0);
});

test('解除的退款配对：自动配对跳过，原单按全额算', () => {
  const state = normalizePairs({
    v: 1,
    items: { [pairKeyOf('wechat:e1', 'wechat:r1')]: { status: 'ignored', kind: 'refund' } },
  });
  const records = linkRefunds([expense({ id: 'e1', amount: 100 }), refund({ id: 'r1', amount: 100 })], state);
  assert.equal(records.find((item) => item.id === 'e1').refundedAmount || 0, 0);
  assert.equal(records.find((item) => item.id === 'r1').refundOfId || '', '');
  assert.equal(computeTotals(records, DEFAULT_SCOPE).expense, 100);
});

test('手动配对占用的原单金额，自动配对时不会重复使用', () => {
  const state = normalizePairs({
    v: 1,
    items: { [pairKeyOf('wechat:e1', 'wechat:r_manual')]: { status: 'confirmed', kind: 'refund' } },
  });
  const records = linkRefunds(
    [
      expense({ id: 'e1', amount: 100 }),
      refund({ id: 'r_manual', amount: 60, time: at('2026-09-02T10:00:00') }),
      refund({ id: 'r_auto', amount: 60, time: at('2026-09-03T10:00:00') }),
    ],
    state,
  );
  // 原单只剩 40，第二笔 60 的退款配不上
  assert.equal(records.find((item) => item.id === 'e1').refundedAmount, 60);
  assert.equal(records.find((item) => item.id === 'r_auto').refundOfId || '', '');
});