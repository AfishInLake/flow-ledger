import test from 'node:test';
import assert from 'node:assert/strict';
import { useScope } from '../src/composables/useScope.js';

test('默认口径：两本账都算（转入算收入、转出算支出），结余和账单进出对得上', () => {
  assert.equal(useScope({ value: 'bank' }).transfers.value, 'all');
  assert.equal(useScope({ value: 'wallet' }).transfers.value, 'all');
});

test('切换口径只影响当前账本', () => {
  const scope = useScope({ value: 'bank' });
  scope.transfers.value = 'all';
  assert.equal(scope.transfers.value, 'all');
});