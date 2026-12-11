// 标签的连带效果：房租/给家人要落成可计分类，工资要按收入计入。
// 返回 null 表示这些标签不改任何东西。
import { normalizeCategory } from './taxonomy.js';

export const TAG_PRESETS = ['工资', '公司垫付', '还朋友', '房租', '给家人', '报销'];

// 默认不计收支的分类：打上工资/房租标签时必须从这些分类里挪出来，否则统计里看不到
const NEUTRAL = ['资金流转', '转账红包', '投资理财', '提现还款'];

export function tagEffects(tags = [], { category = '', direction = '' } = {}) {
  const has = (tag) => tags.includes(tag);
  // 工资只对收入生效：支出上打工资标签没有意义，别把分类改乱
  if (has('工资') && direction === 'income') {
    return NEUTRAL.includes(category) ? { excluded: false, category: '其他' } : { excluded: false };
  }
  if (has('房租') || has('给家人')) {
    return NEUTRAL.includes(category)
      ? { excluded: false, category: has('房租') ? '居住' : '人情往来' }
      : { excluded: false };
  }
  if (has('公司垫付') || has('还朋友') || has('报销')) return { excluded: true };
  return null;
}

// 载入时把标签的连带分类落到记录上：老数据里「工资 + 资金流转」不能因为分类停在
// 资金流转就不算工资。只改分类，不动计入开关 —— 那要看用户当时是怎么存的。
export function applyTagEffects(records) {
  if (!records || !records.length) return records;
  let changed = false;
  const out = records.map((rec) => {
    const effect = tagEffects(rec.tags, { category: rec.category, direction: rec.direction });
    if (!effect?.category || effect.category === rec.category) return rec;
    changed = true;
    const target = normalizeCategory(effect.category);
    return { ...rec, category: target.name, categoryId: target.id, subcategory: '' };
  });
  return changed ? out : records;
}