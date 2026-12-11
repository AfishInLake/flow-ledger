import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import { useLedger } from '../src/composables/useLedger.js';

const rec = (source, id) => ({ source, id, time: new Date('2026-11-01T10:00:00') });

const bankOf = (records) => {
  const { options } = useLedger(ref(records));
  return options.value.find((item) => item.value === 'bank');
};

test('只导入建行时，银行卡副标题是建设银行', () => {
  const bank = bankOf([rec('ccb', 'a'), rec('ccb', 'b')]);
  assert.ok(bank, '应出现银行卡账本');
  assert.equal(bank.sources, '建设银行');
  assert.equal(bank.count, 2);
});

test('招行和建行一起导入时，银行卡副标题列出两家', () => {
  const bank = bankOf([rec('cmb', 'a'), rec('ccb', 'b'), rec('ccb', 'c')]);
  assert.equal(bank.sources, '招商银行 · 建设银行');
  assert.equal(bank.count, 3);
});

test('钱包副标题按实际导入的来源列出微信和支付宝', () => {
  const { options } = useLedger(ref([rec('wechat', 'a'), rec('alipay', 'b'), rec('ccb', 'c')]));
  const wallet = options.value.find((item) => item.value === 'wallet');
  assert.equal(wallet.sources, '微信 · 支付宝');
  assert.equal(wallet.count, 2);
});