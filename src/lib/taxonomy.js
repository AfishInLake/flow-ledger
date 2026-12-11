// 两层分类：12 个公共大类固定；小类由用户在本机配置。
// 自动分类只输出大类；旧分类在读取时迁移，不重写账单。
export const PUBLIC_GROUPS = [
  { id: 'food', name: '餐饮饮食', order: 1 },
  { id: 'grocery', name: '买菜日用', order: 2 },
  { id: 'housing', name: '居住', order: 3 },
  { id: 'transport', name: '交通出行', order: 4 },
  { id: 'shopping', name: '购物', order: 5 },
  { id: 'digital', name: '数码与订阅', order: 6 },
  { id: 'entertainment', name: '娱乐', order: 7 },
  { id: 'health', name: '医疗健康', order: 8 },
  { id: 'social', name: '人情往来', order: 9 },
  { id: 'learning', name: '学习办公', order: 10 },
  { id: 'money', name: '资金流转', order: 11 },
  { id: 'other', name: '其他', order: 12 },
];

export const GROUP_BY_ID = new Map(PUBLIC_GROUPS.map((group) => [group.id, group]));
export const GROUP_BY_NAME = new Map(PUBLIC_GROUPS.map((group) => [group.name, group]));
export const GROUP_NAMES = PUBLIC_GROUPS.map((group) => group.name);
export const REFUND_CATEGORY = '退款';
export const UNCATEGORIZED_SUBCATEGORY = '未细分';
export const NEUTRAL_GROUP_ID = 'money';

// 旧分类 → 公共大类 + 迁移时保留的小类。
const LEGACY = {
  餐饮: { id: 'food', sub: '餐饮' },
  买菜生鲜: { id: 'grocery', sub: '买菜生鲜' },
  居住: { id: 'housing' },
  交通出行: { id: 'transport' },
  购物: { id: 'shopping' },
  数码云服务: { id: 'digital', sub: '数码云服务' },
  通讯: { id: 'digital', sub: '通讯' },
  娱乐: { id: 'entertainment' },
  医疗健康: { id: 'health' },
  人情往来: { id: 'social' },
  学习办公: { id: 'learning' },
  转账红包: { id: 'money', sub: '转账红包' },
  投资理财: { id: 'money', sub: '投资理财' },
  提现还款: { id: 'money', sub: '提现还款' },
  其他: { id: 'other' },
  退款: { id: 'refund' },
};

export const DEFAULT_SUBCATEGORIES = {
  food: ['餐饮'],
  grocery: ['买菜生鲜'],
  digital: ['数码云服务', '通讯'],
  money: ['转账红包', '投资理财', '提现还款'],
};

export const DEFAULT_BUCKETS = { rent: 'housing', family: 'social' };

export function normalizeCategory(name) {
  const text = String(name || '').trim();
  if (text === REFUND_CATEGORY) return { id: 'refund', name: REFUND_CATEGORY, legacySub: '' };
  const group = GROUP_BY_NAME.get(text);
  if (group) return { id: group.id, name: group.name, legacySub: '' };
  const legacy = LEGACY[text];
  if (legacy) {
    const target = GROUP_BY_ID.get(legacy.id);
    return { id: legacy.id, name: target?.name || text, legacySub: legacy.sub || '' };
  }
  return { id: 'other', name: '其他', legacySub: '' };
}

export function groupIdOf(record) {
  if (!record) return 'other';
  if (record.isRefund) return 'refund';
  if (record.categoryId && GROUP_BY_ID.has(record.categoryId)) return record.categoryId;
  return normalizeCategory(record.category).id;
}

export function groupNameOf(record) {
  if (record?.isRefund) return REFUND_CATEGORY;
  const id = groupIdOf(record);
  return GROUP_BY_ID.get(id)?.name || '其他';
}

export function subcategoryOf(record) {
  if (!record || record.isRefund) return '';
  return String(record.subcategory || '').trim();
}

export function displaySubcategory(record) {
  return subcategoryOf(record) || UNCATEGORIZED_SUBCATEGORY;
}

export function isKnownCategory(name) {
  const text = String(name || '').trim();
  return text === REFUND_CATEGORY || GROUP_BY_NAME.has(text) || Boolean(LEGACY[text]);
}

export function isNeutralCategory(name) {
  return normalizeCategory(name).id === NEUTRAL_GROUP_ID;
}

export function isNeutralRecord(record) {
  return groupIdOf(record) === NEUTRAL_GROUP_ID;
}

export function applyTaxonomy(record, taxonomy = null) {
  if (!record) return record;
  if (record.isRefund) {
    return { ...record, category: REFUND_CATEGORY, categoryId: 'refund', subcategory: '' };
  }
  const normalized = normalizeCategory(record.category);
  let subcategory = subcategoryOf(record) || normalized.legacySub || '';
  // 用户删掉某个小类后，引用它的记录回落到“未细分”，不能继续显示幽灵小类。
  const allowed = taxonomy?.subcategories?.[normalized.id];
  if (allowed && subcategory && !allowed.includes(subcategory)) subcategory = '';
  return {
    ...record,
    category: normalized.name,
    categoryId: normalized.id,
    subcategory,
  };
}

// 退款行需要知道原单所在大类；批量处理时一并回写，避免分类规则/覆盖改完后退款判断用旧值。
export function applyTaxonomyToRecords(records, taxonomy = null) {
  if (!Array.isArray(records)) return [];
  const mapped = records.map((record) => applyTaxonomy(record, taxonomy));
  const byKey = new Map(mapped.map((record) => [`${record.source}:${record.id}`, record]));
  return mapped.map((record) => {
    if (!record.isRefund || !record.refundOfId) return record;
    const original = byKey.get(`${record.source}:${record.refundOfId}`);
    if (!original) return record;
    return {
      ...record,
      refundOfCategory: original.category,
      refundOfCategoryId: original.categoryId,
    };
  });
}

export function normalizeTaxonomy(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const input = source.subcategories && typeof source.subcategories === 'object' ? source.subcategories : {};
  const subcategories = {};
  for (const group of PUBLIC_GROUPS) {
    const values = Array.isArray(input[group.id]) ? input[group.id] : DEFAULT_SUBCATEGORIES[group.id] || [];
    const seen = new Set();
    subcategories[group.id] = values
      .map((value) => (typeof value === 'string' ? value.trim().slice(0, 12) : ''))
      .filter((value) => value && !seen.has(value) && seen.add(value));
  }
  const bucketsInput = source.buckets && typeof source.buckets === 'object' ? source.buckets : {};
  const buckets = {
    rent: GROUP_BY_ID.has(bucketsInput.rent) ? bucketsInput.rent : DEFAULT_BUCKETS.rent,
    family: GROUP_BY_ID.has(bucketsInput.family) ? bucketsInput.family : DEFAULT_BUCKETS.family,
  };
  return { v: 1, subcategories, buckets };
}

export function addSubcategory(taxonomy, groupId, name) {
  const next = normalizeTaxonomy(taxonomy);
  const clean = String(name || '').trim().slice(0, 12);
  if (!GROUP_BY_ID.has(groupId) || !clean) return next;
  if (!next.subcategories[groupId].includes(clean)) next.subcategories[groupId].push(clean);
  return next;
}

export function removeSubcategory(taxonomy, groupId, name) {
  const next = normalizeTaxonomy(taxonomy);
  if (!GROUP_BY_ID.has(groupId)) return next;
  next.subcategories[groupId] = next.subcategories[groupId].filter((item) => item !== name);
  return next;
}

export function renameSubcategory(taxonomy, groupId, from, to) {
  const next = normalizeTaxonomy(taxonomy);
  const clean = String(to || '').trim().slice(0, 12);
  if (!GROUP_BY_ID.has(groupId) || !clean) return next;
  const list = next.subcategories[groupId];
  const index = list.indexOf(from);
  if (index < 0) return next;
  if (!list.includes(clean)) list[index] = clean;
  else list.splice(index, 1);
  return next;
}

export function setBucket(taxonomy, name, groupId) {
  const next = normalizeTaxonomy(taxonomy);
  if ((name === 'rent' || name === 'family') && GROUP_BY_ID.has(groupId)) next.buckets[name] = groupId;
  return next;
}