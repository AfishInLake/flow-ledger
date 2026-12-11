import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import { useFilters } from '../src/composables/useFilters.js';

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

const rows = [
  synth({ id: 'a', tags: ['公司垫付'] }),
  synth({ id: 'b' }),
  synth({ id: 'c', excludedFromSpend: true }),
  synth({ id: 'd', isRefund: true, refundMatched: false, source: 'alipay', direction: 'income', amount: 9.9 }),
];

test('filters 默认带上 tags / exclude / refundUnmatched', () => {
  const f = useFilters(ref(rows));
  assert.equal(f.tags.value, '');
  assert.equal(f.exclude.value, '');
  assert.equal(f.refundUnmatched.value, false);
  assert.equal(f.filtered.value.length, rows.length);
});

test('tags / exclude / refundUnmatched 会参与筛选', () => {
  const f = useFilters(ref(rows));
  f.tags.value = '公司垫付';
  assert.deepEqual(f.filtered.value.map((r) => r.id), ['a']);
  f.tags.value = '';
  f.exclude.value = 'yes';
  assert.deepEqual(f.filtered.value.map((r) => r.id), ['c']);
  f.exclude.value = '';
  f.refundUnmatched.value = true;
  assert.deepEqual(f.filtered.value.map((r) => r.id), ['d']);
});

test('resetFilters 一并清空 tags / exclude / refundUnmatched', () => {
  const f = useFilters(ref(rows));
  f.tags.value = '公司垫付';
  f.exclude.value = 'no';
  f.refundUnmatched.value = true;
  f.resetFilters();
  assert.equal(f.tags.value, '');
  assert.equal(f.exclude.value, '');
  assert.equal(f.refundUnmatched.value, false);
  assert.equal(f.filtered.value.length, rows.length);
});

test('全部记录不分页：筛选结果一次给全，不再切片', () => {
  const many = Array.from({ length: 120 }, (_, i) => synth({ id: String(i), time: new Date(2026, 10, 1, 0, i) }));
  const f = useFilters(ref(many));
  assert.equal(f.filtered.value.length, 120);
  assert.equal(f.pageRows, undefined);
  assert.equal(f.pages, undefined);
  assert.equal(f.goPage, undefined);
});