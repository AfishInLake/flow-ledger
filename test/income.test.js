import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyIncome } from '../src/lib/income.js';
import { computeTotals, incomeRows } from '../src/lib/stats.js';

const rec = (overrides = {}) => ({
  id: 'x',
  source: 'cmb',
  time: new Date('2026-01-04T12:00:00'),
  direction: 'income',
  amount: 100,
  category: '其他',
  counterparty: '',
  item: '',
  method: '',
  status: '',
  isRefund: false,
  voided: false,
  raw: {},
  ...overrides,
});

test('收入按原文分类：工资、利息、报销、退款、转账', () => {
  assert.equal(classifyIncome(rec({ item: '代发工资', raw: { summary: '代发工资' } })), '工资');
  assert.equal(classifyIncome(rec({ item: '账户结息', raw: { summary: '账户结息' } })), '利息');
  assert.equal(classifyIncome(rec({ item: '差旅报销' })), '报销');
  assert.equal(classifyIncome(rec({ isRefund: true, category: '退款' })), '退款');
  assert.equal(classifyIncome(rec({ category: '转账红包', counterparty: '王小明' })), '转账收入');
});

test('打了工资标签的汇兑收入也算工资，不被摘要关键词卡住', () => {
  const salary = rec({ id: 'salary', amount: 7524.28, item: '汇兑', tags: ['工资'] });
  assert.equal(classifyIncome(salary), '工资');
  const rows = incomeRows([salary]);
  assert.equal(rows.find((row) => row.name === '工资').amount, 7524.28);
  // 退款还是退款，标签不能把退款变成工资
  assert.equal(classifyIncome(rec({ isRefund: true, category: '退款', tags: ['工资'] })), '退款');
});

test('老数据：分类还停在资金流转，但打了工资标签的收入照样算真实收入', () => {
  const legacy = rec({ id: 'legacy', amount: 7524.28, item: '汇兑', category: '资金流转', categoryId: 'money', tags: ['工资'] });
  const other = rec({ id: 'transfer', amount: 3000, category: '转账红包', counterparty: '王小明' });
  const totals = computeTotals([legacy, other]);
  assert.equal(totals.income, 7524.28, '工资标签压过资金流转分类，转账仍然不计');
  assert.equal(incomeRows([legacy]).find((row) => row.name === '工资').amount, 7524.28);
});

test('收入结构：默认不计转账，但工资和利息照常统计', () => {
  const records = [
    rec({ id: 'salary', amount: 4542.5, item: '代发工资', raw: { summary: '代发工资' } }),
    rec({ id: 'interest', amount: 1.42, item: '账户结息', raw: { summary: '账户结息' } }),
    rec({ id: 'transfer', amount: 3000, category: '转账红包', counterparty: '王小明' }),
    rec({ id: 'refund', amount: 100, isRefund: true, category: '退款', direction: 'income' }),
    rec({ id: 'other', source: 'wechat', amount: 70, item: '收钱码收款' }),
  ];

  const normal = incomeRows(records);
  assert.equal(normal.find((row) => row.name === '工资').amount, 4542.5);
  assert.equal(normal.find((row) => row.name === '利息').amount, 1.42);
  assert.equal(normal.find((row) => row.name === '退款').amount, 100);
  assert.equal(normal.find((row) => row.name === '转账收入'), undefined);
  assert.equal(normal.reduce((sum, row) => sum + row.amount, 0), 4713.92);

  const all = incomeRows(records, { transfers: 'all', refundsOffset: true });
  assert.equal(all.find((row) => row.name === '转账收入').amount, 3000);
  assert.equal(all.reduce((sum, row) => sum + row.amount, 0), 7713.92);
});