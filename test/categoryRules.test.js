import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCategoryRules,
  countRuleMatches,
  matchCategoryRule,
  normalizeRules,
  removeRuleById,
  ruleImpact,
  upsertRule,
} from '../src/lib/categoryRules.js';
import { categoryRows, computeTotals } from '../src/lib/stats.js';

const rec = (counterparty, category, patch = {}) => ({
  id: `${counterparty}|${category}`,
  source: 'alipay',
  time: new Date('2026-11-01T10:00:00'),
  direction: 'expense',
  amount: 10,
  category,
  counterparty,
  item: '',
  method: '',
  status: '',
  isRefund: false,
  voided: false,
  ...patch,
});

const rules = [{ id: 'r1', keyword: '好味面馆上海一分店', category: '餐饮' }];

test('按交易对方包含关键字：命中改分类，不碰其他人和原数组', () => {
  const input = [
    rec('好味面馆上海一分店', '其他', { amount: 12 }),
    rec('好味面馆上海二分店', '其他', { amount: 14 }),
    rec('上海拉扎斯信息科技有限公司', '餐饮饮食'),
  ];
  const out = applyCategoryRules(input, rules);
  assert.deepEqual(
    out.map((row) => row.category),
    ['餐饮饮食', '其他', '餐饮饮食'],
  );
  assert.equal(out[0].amount, 12);
  assert.equal(input[0].category, '其他');
  assert.equal(out[0].categoryRule, 'r1');
});

test('关键字忽略空格和英文大小写', () => {
  const record = rec('Good Cafe（上海）', '其他');
  assert.equal(matchCategoryRule(record, [{ id: 'r', keyword: 'GoodCafe（上海）', category: '餐饮' }])?.category, '餐饮');
  assert.equal(matchCategoryRule(rec('GOOD CAFE 北京', '其他'), [{ id: 'r', keyword: ' Good Cafe 北京 ', category: '餐饮' }])?.category, '餐饮');
});

test('多条规则按顺序命中第一条', () => {
  const record = rec('上海好味餐饮有限公司', '其他');
  const hit = matchCategoryRule(record, [
    { id: 'a', keyword: '上海好味餐饮有限公司', category: '餐饮' },
    { id: 'b', keyword: '上海', category: '购物', match: 'contains' },
  ]);
  assert.equal(hit.id, 'a');
});

test('空关键字不匹配任何人', () => {
  assert.equal(matchCategoryRule(rec('任何商户', '其他'), [{ id: 'r', keyword: '  ', category: '餐饮' }]), null);
});

test('统计命中笔数：不分收/支，按对手名匹配', () => {
  const input = [
    rec('好味面馆上海一分店', '其他'),
    rec('好味面馆上海二分店', '其他', { direction: 'income' }),
    rec('别的商户', '其他'),
  ];
  assert.equal(countRuleMatches(input, '好味面馆上海一分店'), 1);
  assert.equal(countRuleMatches(input, { keyword: '好味面馆', match: 'contains' }), 2);
  assert.equal(countRuleMatches(input, ' 良好 阁 '), 0);
  assert.equal(countRuleMatches(input, ''), 0);
});

test('新增或更新标记：同关键字只留一条并排到最前', () => {
  const base = [{ id: 'old', keyword: '好味面馆', category: '其他' }];
  const updated = upsertRule(base, { keyword: ' 好味面馆 ', category: '餐饮' }, 'new');
  assert.equal(updated.length, 1);
  assert.deepEqual(updated[0], { id: 'new', keyword: '好味面馆', category: '餐饮' });

  const added = upsertRule(updated, { keyword: '优酷', category: '娱乐' }, 'second');
  assert.deepEqual(
    added.map((rule) => rule.id),
    ['second', 'new'],
  );
});

test('删除标记', () => {
  const list = [
    { id: 'a', keyword: 'A', category: '餐饮' },
    { id: 'b', keyword: 'B', category: '娱乐' },
  ];
  assert.deepEqual(
    removeRuleById(list, 'a').map((rule) => rule.id),
    ['b'],
  );
  assert.equal(removeRuleById(list, 'missing').length, 2);
});

test('标记后的记录直接进入分类统计', () => {
  const input = [
    rec('优酷信息技术（北京）有限公司', '其他', { amount: 14 }),
    rec('超市', '买菜生鲜', { amount: 30 }),
  ];
  const rows = categoryRows(applyCategoryRules(input, [{ id: 'r', keyword: '优酷信息技术（北京）有限公司', category: '娱乐' }]));
  assert.equal(rows.find((row) => row.name === '娱乐').amount, 14);
  assert.equal(rows.find((row) => row.name === '其他'), undefined);
  assert.equal(rows.reduce((sum, row) => sum + row.amount, 0), 44);
});

test('规则可以限制来源和方向', () => {
  const rule = { id: 'r', keyword: '某店', category: '餐饮', source: 'alipay', direction: 'income' };
  assert.ok(matchCategoryRule(rec('某店', '其他', { source: 'alipay', direction: 'income' }), [rule]));
  assert.equal(matchCategoryRule(rec('某店', '其他', { source: 'wechat', direction: 'income' }), [rule]), null);
  assert.equal(matchCategoryRule(rec('某店', '其他', { source: 'alipay', direction: 'expense' }), [rule]), null);
});

test('规则可以按商品说明匹配', () => {
  const rule = { id: 'r', keyword: '红烧牛肉面', category: '餐饮', field: 'item' };
  assert.ok(matchCategoryRule(rec('某店', '其他', { item: '红烧牛肉面' }), [rule]));
  assert.equal(matchCategoryRule(rec('牛肉面馆', '其他', { item: '米饭' }), [rule]), null);
});

test('默认完全相等，contains 需要显式开启', () => {
  const exact = { id: 'r', keyword: '好味面馆', category: '餐饮' };
  assert.ok(matchCategoryRule(rec('好味面馆', '其他'), [exact]));
  assert.equal(matchCategoryRule(rec('好味面馆上海店', '其他'), [exact]), null);
  assert.ok(matchCategoryRule(rec('好味面馆上海店', '其他'), [{ ...exact, match: 'contains' }]));
});

test('完全匹配：王不会命中老王商店', () => {
  const rule = { id: 'r', keyword: '王', category: '餐饮' };
  assert.ok(matchCategoryRule(rec('王', '其他'), [rule]));
  assert.equal(matchCategoryRule(rec('老王商店', '其他'), [rule]), null);
  const out = applyCategoryRules([rec('王', '其他'), rec('老王商店', '其他')], [rule]);
  assert.equal(out[0].category, '餐饮饮食');
  assert.equal(out[1].category, '其他');
});

test('退款行不会被分类规则改写', () => {
  const input = [rec('某店', '退款', { isRefund: true, direction: 'income' })];
  const out = applyCategoryRules(input, [{ id: 'r', keyword: '某店', category: '餐饮' }]);
  assert.equal(out[0].category, '退款');
});

test('规则影响统计：转账被改成可计支出时给出提示', () => {
  const input = [rec('妈妈', '转账红包', { amount: 100 })];
  const impact = ruleImpact(input, { id: 'r', keyword: '妈妈', category: '人情往来' });
  assert.equal(impact.count, 1);
  assert.equal(impact.neutralToCounted, 1);
  assert.equal(impact.countedToNeutral, 0);
});

test('规则改原单分类后，退款收入判断跟随原单', () => {
  const original = rec('妈妈', '转账红包', { id: 'e1', amount: 100 });
  const refund = rec('妈妈', '退款', {
    id: 'r1',
    amount: 100,
    direction: 'income',
    isRefund: true,
    refundMatched: true,
    refundOfId: 'e1',
    refundOfCategory: '转账红包',
  });
  const out = applyCategoryRules([original, refund], [{ id: 'r', keyword: '妈妈', category: '人情往来' }]);
  assert.equal(out.find((item) => item.id === 'e1').category, '人情往来');
  assert.equal(out.find((item) => item.id === 'r1').refundOfCategory, '人情往来');

  const totals = computeTotals(out, { transfers: 'none', refundsOffset: false });
  assert.equal(totals.expense, 100);
  assert.equal(totals.income, 100);
  assert.equal(totals.balance, 0);
});

test('同商户规则带标签：工资自动带到每一笔，不冲掉这笔自己的标签', () => {
  const name = '上海康宁护理站有限公司';
  const input = [
    rec(name, '其他', { direction: 'income', tags: ['自定义'] }),
    rec(name, '其他', { direction: 'income' }),
    rec('别的商户', '其他', { direction: 'income' }),
  ];
  const rule = { id: 'r', keyword: name, category: '其他', tags: ['工资'] };
  const impact = ruleImpact(input, rule);
  assert.equal(impact.count, 2);
  // 分类没变、标签已经有了：不算“会改”
  assert.equal(ruleImpact([rec(name, '其他', { tags: ['工资'] })], rule).count, 0);

  const out = applyCategoryRules(input, [rule]);
  assert.deepEqual(out[0].tags, ['自定义', '工资']);
  assert.deepEqual(out[1].tags, ['工资']);
  assert.equal(out[2].tags, undefined);
  assert.equal(out[1].categoryRule, 'r');
});

test('更新同关键字规则：没传标签沿用旧标签，传了才换', () => {
  const base = [{ id: 'old', keyword: '某某护理站', category: '其他', tags: ['工资'] }];
  const keep = upsertRule(base, { keyword: '某某护理站', category: '其他' }, 'new');
  assert.deepEqual(keep[0].tags, ['工资']);

  const replaced = upsertRule(keep, { keyword: '某某护理站', category: '其他', tags: ['工资', '报销'] }, 'newer');
  assert.deepEqual(replaced[0].tags, ['工资', '报销']);

  const cleared = upsertRule(replaced, { keyword: '某某护理站', category: '其他', tags: [] }, 'newest');
  assert.equal(cleared[0].tags, undefined);
});

test('本机规则读取：保留标签，非法分类和空关键字丢掉', () => {
  const out = normalizeRules([
    { id: 'a', keyword: '某某护理站', category: '其他', tags: [' 工资 ', '工资', ''] },
    { keyword: '坏分类', category: '不存在的分类' },
    { keyword: '  ', category: '餐饮饮食' },
    'bad',
  ]);
  assert.deepEqual(out, [{ id: 'a', keyword: '某某护理站', category: '其他', tags: ['工资'] }]);
});