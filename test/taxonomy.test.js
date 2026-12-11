import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PUBLIC_GROUPS,
  normalizeCategory,
  applyTaxonomy,
  applyTaxonomyToRecords,
  normalizeTaxonomy,
  addSubcategory,
  removeSubcategory,
  renameSubcategory,
  setBucket,
  isNeutralRecord,
} from '../src/lib/taxonomy.js';

test('公共大类固定为 12 个', () => {
  assert.equal(PUBLIC_GROUPS.length, 12);
  assert.deepEqual(PUBLIC_GROUPS.map((group) => group.name), [
    '餐饮饮食', '买菜日用', '居住', '交通出行', '购物', '数码与订阅',
    '娱乐', '医疗健康', '人情往来', '学习办公', '资金流转', '其他',
  ]);
});

test('旧分类映射到大类并带上迁移小类', () => {
  assert.deepEqual(normalizeCategory('通讯'), { id: 'digital', name: '数码与订阅', legacySub: '通讯' });
  assert.deepEqual(normalizeCategory('转账红包'), { id: 'money', name: '资金流转', legacySub: '转账红包' });
  assert.deepEqual(normalizeCategory('餐饮饮食'), { id: 'food', name: '餐饮饮食', legacySub: '' });
  assert.deepEqual(normalizeCategory('未知分类'), { id: 'other', name: '其他', legacySub: '' });
});

test('applyTaxonomy 输出 L1 + L2，退款单独处理', () => {
  const old = applyTaxonomy({ id: '1', source: 'wechat', category: '数码云服务' });
  assert.equal(old.category, '数码与订阅');
  assert.equal(old.categoryId, 'digital');
  assert.equal(old.subcategory, '数码云服务');

  const fresh = applyTaxonomy({ id: '2', source: 'wechat', category: '数码与订阅' });
  assert.equal(fresh.subcategory, '');

  const refund = applyTaxonomy({ id: '3', source: 'wechat', isRefund: true, category: '退款' });
  assert.equal(refund.category, '退款');
  assert.equal(refund.categoryId, 'refund');
});

test('退款行跟随原单的大类', () => {
  const rows = applyTaxonomyToRecords([
    { id: 'e1', source: 'wechat', category: '餐饮', amount: 100 },
    { id: 'r1', source: 'wechat', category: '退款', isRefund: true, refundOfId: 'e1', amount: 100 },
  ]);
  assert.equal(rows[1].refundOfCategory, '餐饮饮食');
  assert.equal(rows[1].refundOfCategoryId, 'food');
});

test('taxonomy 默认小类、增删改和首页桶配置', () => {
  const base = normalizeTaxonomy(null);
  assert.deepEqual(base.subcategories.digital, ['数码云服务', '通讯']);
  assert.deepEqual(base.subcategories.money, ['转账红包', '投资理财', '提现还款']);
  assert.equal(base.buckets.rent, 'housing');

  const added = addSubcategory(base, 'food', '早餐');
  assert.ok(added.subcategories.food.includes('早餐'));
  const renamed = renameSubcategory(added, 'food', '早餐', '早点');
  assert.ok(renamed.subcategories.food.includes('早点'));
  const removed = removeSubcategory(renamed, 'food', '早点');
  assert.equal(removed.subcategories.food.includes('早点'), false);
  assert.equal(setBucket(base, 'rent', 'social').buckets.rent, 'social');
});

test('用户删掉小类后，引用它的记录回落到未细分', () => {
  const tax = normalizeTaxonomy({ subcategories: { digital: ['通讯'] } });
  const record = applyTaxonomy({ id: '1', source: 'wechat', category: '数码云服务' }, tax);
  assert.equal(record.category, '数码与订阅');
  assert.equal(record.subcategory, '');
});

test('资金流转是中性大类，旧转账分类也能识别', () => {
  assert.equal(isNeutralRecord({ category: '转账红包' }), true);
  assert.equal(isNeutralRecord({ category: '资金流转' }), true);
  assert.equal(isNeutralRecord({ category: '餐饮' }), false);
});