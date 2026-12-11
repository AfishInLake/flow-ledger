import test from 'node:test';
import assert from 'node:assert/strict';

const LS_KEY = 'flow-ledger:overrides';
const memory = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => memory.set(key, String(value)),
  },
});

const { useOverrides } = await import('../src/composables/useOverrides.js');

const seed = (items) => {
  memory.clear();
  if (items) memory.set(LS_KEY, JSON.stringify({ v: 1, items }));
};

test('setOverride 会写内存并持久化到 localStorage', () => {
  seed();
  const store = useOverrides();
  store.setOverride('wechat:1', { exclude: true, note: '客户现场', tags: ['公司垫付'] });
  assert.deepEqual(store.overrides.value.items['wechat:1'], {
    exclude: true,
    tags: ['公司垫付'],
    note: '客户现场',
  });
  assert.deepEqual(JSON.parse(memory.get(LS_KEY)).items['wechat:1'], {
    exclude: true,
    tags: ['公司垫付'],
    note: '客户现场',
  });
});

test('非法 patch 被清掉，不留下空条目', () => {
  seed();
  const store = useOverrides();
  store.setOverride('wechat:1', { exclude: 'yes', category: '不存在', tags: 'x', note: 7 });
  assert.equal(store.overrides.value.items['wechat:1'], undefined);
  assert.deepEqual(JSON.parse(memory.get(LS_KEY)).items, {});
});

test('removeOverride / removeTag / clearAll 都会落盘', () => {
  seed({
    'wechat:1': { tags: ['公司垫付', '房租'], note: '客户现场' },
    'wechat:2': { tags: ['公司垫付'] },
  });
  const store = useOverrides();
  store.removeTag('公司垫付');
  assert.deepEqual(store.overrides.value.items, {
    'wechat:1': { tags: ['房租'], note: '客户现场' },
  });

  store.removeOverride('wechat:1');
  assert.deepEqual(store.overrides.value.items, {});
  assert.deepEqual(JSON.parse(memory.get(LS_KEY)).items, {});

  store.setOverride('wechat:9', { note: '备注' });
  store.clearAll();
  assert.deepEqual(store.overrides.value.items, {});
  assert.deepEqual(JSON.parse(memory.get(LS_KEY)).items, {});
});

test('坏 JSON 或非法存档读出来是空结构', () => {
  memory.clear();
  memory.set(LS_KEY, '{bad json');
  assert.deepEqual(useOverrides().overrides.value, { v: 1, items: {} });

  seed({ 'wechat:1': { exclude: 'yes', category: '不存在', tags: 7, note: null } });
  assert.deepEqual(useOverrides().overrides.value, { v: 1, items: { 'wechat:1': {} } });
});