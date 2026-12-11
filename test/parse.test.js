import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTable, parseAmount } from '../src/lib/normalize.js';

test('金额容错：带 ¥、千分位和空格也能解析', () => {
  assert.equal(parseAmount('¥12.50'), 12.5);
  assert.equal(parseAmount(' 1,234.56 '), 1234.56);
  assert.equal(parseAmount('18'), 18);
});

test('金额解析失败会报错，不会静默变成 0', () => {
  assert.throws(() => parseAmount('abc'), /金额无法解析/);
  assert.throws(() => parseAmount(''), /金额无法解析/);
});

test('归一化时金额格式变化不会变成 0', () => {
  const table = [
    ['微信支付账单明细'],
    ['交易时间', '交易类型', '交易对方', '商品', '收/支', '金额(元)', '支付方式', '当前状态', '交易单号'],
    ['2026-09-01 10:00:00', '商户消费', '某店', '/', '支出', '¥12.50', '零钱', '支付成功', 'wx-1'],
  ];
  const { records } = normalizeTable('wechat', table);
  assert.equal(records[0].amount, 12.5);
});