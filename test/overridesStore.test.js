import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeOverrides } from '../src/lib/overridesStore.js';

test('合法 overrides 保留，非法值被清掉', () => {
  const out = normalizeOverrides({
    v: 9,
    items: {
      'wechat:1': { exclude: true, category: '餐饮饮食',
    subcategory: '餐饮', tags: ['公司垫付'], note: '客户现场' },
      'wechat:2': { exclude: 'yes', category: '不存在', tags: 'x', note: 7 },
      'wechat:3': null,
    },
  });
  assert.equal(out.v, 1);
  assert.deepEqual(out.items['wechat:1'], {
    exclude: true,
    category: '餐饮饮食',
    subcategory: '餐饮',
    tags: ['公司垫付'],
    note: '客户现场',
  });
  assert.deepEqual(out.items['wechat:2'], {});
  assert.equal(out.items['wechat:3'], undefined);
});

test('坏 JSON / 空值返回空结构', () => {
  assert.deepEqual(normalizeOverrides(null), { v: 1, items: {} });
  assert.deepEqual(normalizeOverrides('bad'), { v: 1, items: {} });
});

test('合法 JSON 字符串会被解析，标签去空白并截断', () => {
  const out = normalizeOverrides(
    JSON.stringify({
      v: 1,
      items: {
        'alipay:9': { tags: ['  公司垫付  ', '', 7, '一二三四五六七八九十十一十二十三'], note: 'x'.repeat(220) },
      },
    }),
  );
  assert.deepEqual(out.items['alipay:9'].tags, ['公司垫付', '一二三四五六七八九十十一']);
  assert.equal(out.items['alipay:9'].note.length, 200);
});