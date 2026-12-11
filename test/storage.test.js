import test from 'node:test';
import assert from 'node:assert/strict';
import { SNAPSHOT_VERSION, deserializeSnapshot, serializeSnapshot } from '../src/lib/storage.js';

const group = {
  fileName: '微信支付账单.xlsx',
  kind: 'wechat',
  meta: { sourceLabel: '微信', declared: { count: 1, income: 0, expense: 12.5, neutral: 0 } },
  records: [
    {
      id: '42',
      source: 'wechat',
      time: new Date(2026, 10, 23, 18, 30, 16),
      direction: 'expense',
      amount: 12.5,
      category: '餐饮',
      counterparty: '面馆',
      item: '牛肉面',
      method: '零钱',
      status: '支付成功',
      isRefund: false,
      voided: false,
      raw: { type: '商户消费', rawDir: '支出' },
    },
  ],
};

test('存档往返后时间是 Date，金额与分类不丢', () => {
  const snap = deserializeSnapshot(serializeSnapshot([group]));
  assert.ok(snap);
  const rec = snap.groups[0].records[0];
  assert.equal(rec.time instanceof Date, true);
  assert.equal(rec.time.getFullYear(), 2026);
  assert.equal(rec.time.getMonth(), 10);
  assert.equal(rec.time.getHours(), 18);
  assert.equal(rec.amount, 12.5);
  assert.equal(rec.category, '餐饮');
  assert.equal(snap.groups[0].meta.sourceLabel, '微信');
  assert.ok(snap.savedAt);
});

test('版本不符、坏 JSON、坏记录都返回 null', () => {
  const bumped = JSON.parse(serializeSnapshot([group]));
  bumped.v = SNAPSHOT_VERSION + 1;
  assert.equal(deserializeSnapshot(JSON.stringify(bumped)), null);
  assert.equal(deserializeSnapshot('not json'), null);
  assert.equal(deserializeSnapshot(''), null);
  assert.equal(
    deserializeSnapshot(JSON.stringify({ v: SNAPSHOT_VERSION, groups: [{ fileName: 'x', records: [{ amount: 1, time: 5 }] }] })),
    null,
  );
});

test('空账单不产生存档', () => {
  assert.equal(deserializeSnapshot(serializeSnapshot([])), null);
});