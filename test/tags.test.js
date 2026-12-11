import test from 'node:test';
import assert from 'node:assert/strict';
import { TAG_PRESETS, applyTagEffects, tagEffects } from '../src/lib/tags.js';

test('工资标签：收入自动落成可计入的「其他」，不会再留在资金流转', () => {
  assert.deepEqual(tagEffects(['工资'], { category: '资金流转', direction: 'income' }), {
    excluded: false,
    category: '其他',
  });
  // 已经是正经分类就不动它
  assert.deepEqual(tagEffects(['工资'], { category: '其他', direction: 'income' }), { excluded: false });
  // 支出上打工资标签没有意义，不改分类也不改计入开关
  assert.equal(tagEffects(['工资'], { category: '资金流转', direction: 'expense' }), null);
});

test('房租/给家人：保持原来的自动改分类行为', () => {
  assert.deepEqual(tagEffects(['房租'], { category: '资金流转', direction: 'expense' }), {
    excluded: false,
    category: '居住',
  });
  assert.deepEqual(tagEffects(['给家人'], { category: '转账红包', direction: 'expense' }), {
    excluded: false,
    category: '人情往来',
  });
  // 已计入的消费分类不动
  assert.deepEqual(tagEffects(['房租'], { category: '居住', direction: 'expense' }), { excluded: false });
});

test('公司垫付/还朋友/报销：默认不计入个人支出', () => {
  assert.deepEqual(tagEffects(['公司垫付'], { category: '餐饮饮食', direction: 'expense' }), { excluded: true });
  assert.deepEqual(tagEffects(['还朋友', '报销'], { category: '其他', direction: 'expense' }), { excluded: true });
  // 房租优先：房租 + 报销时仍然计入
  assert.deepEqual(tagEffects(['房租', '报销'], { category: '居住', direction: 'expense' }), { excluded: false });
});

test('没有这些标签时不改任何东西', () => {
  assert.equal(tagEffects([], { category: '餐饮饮食', direction: 'expense' }), null);
  assert.equal(tagEffects(['自定义'], { category: '餐饮饮食', direction: 'expense' }), null);
});

test('预设标签里有工资，方便直接点', () => {
  assert.ok(TAG_PRESETS.includes('工资'));
});

test('老数据载入：工资标签把停在资金流转的收入归位成其他', () => {
  const rows = applyTagEffects([
    { id: 'a', direction: 'income', category: '资金流转', categoryId: 'money', subcategory: '', tags: ['工资'], amount: 100 },
    { id: 'b', direction: 'income', category: '其他', categoryId: 'other', subcategory: '', tags: ['工资'], amount: 100 },
    { id: 'c', direction: 'expense', category: '资金流转', categoryId: 'money', subcategory: '', tags: [], amount: 100 },
    { id: 'd', direction: 'expense', category: '资金流转', categoryId: 'money', subcategory: '', tags: ['房租'], amount: 100 },
  ]);
  assert.equal(rows[0].category, '其他');
  assert.equal(rows[0].categoryId, 'other');
  assert.equal(rows[0].subcategory, '');
  assert.deepEqual(rows[0].tags, ['工资'], '标签要保留');
  assert.equal(rows[1].category, '其他', '已经是其他就不动');
  assert.equal(rows[2].category, '资金流转', '没标签不动');
  assert.equal(rows[3].category, '居住', '支出上的房租标签同样归位');
});