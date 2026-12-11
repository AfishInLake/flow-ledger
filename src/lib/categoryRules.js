import { isKnownCategory, isNeutralCategory, normalizeCategory } from './taxonomy.js';

// 手工分类标记：按交易对方/商品/交易类型改分类。
// 退款行不参与，避免把「退款」改成消费分类；转账改成可计支出时由 ruleImpact 提示。
const normalize = (text) => String(text || '').replace(/\s+/g, '').toLowerCase();

let seq = 0;

function nextId() {
  return `rule-${Date.now().toString(36)}-${(seq++).toString(36)}`;
}

function fieldValue(record, field) {
  if (field === 'item') return record.item;
  if (field === 'type') {
    return record.raw?.type || record.raw?.alipayCategory || record.item;
  }
  if (field === 'any') {
    return [record.counterparty, record.item, record.raw?.type, record.raw?.alipayCategory].filter(Boolean).join(' ');
  }
  return record.counterparty;
}

function targetOf(rule) {
  const normalized = normalizeCategory(rule?.category);
  return {
    category: normalized.name,
    categoryId: normalized.id,
    subcategory: String(rule?.subcategory || '').trim() || normalized.legacySub || '',
  };
}

// 规则里的标签：做去空格去重，保证保存和读取都稳定
function tagsOf(rule) {
  if (!Array.isArray(rule?.tags)) return [];
  return [...new Set(rule.tags.map((tag) => String(tag).trim()).filter(Boolean))];
}

// 一笔记录被规则命中后要怎么改：分类/小类变化 + 需要补上的标签
function effectOf(rec, rule) {
  const target = rule?.category ? targetOf(rule) : null;
  const categoryChanged = Boolean(
    target && (target.category !== rec.category || target.subcategory !== (rec.subcategory || '')),
  );
  const incoming = tagsOf(rule);
  const tags = incoming.length ? [...new Set([...(rec.tags || []), ...incoming])] : null;
  const tagsChanged = Boolean(tags && tags.length !== (rec.tags || []).length);
  return { target, categoryChanged, tags, tagsChanged };
}

function ruleMatches(record, rule) {
  if (!record || record.isRefund) return false;
  if (!rule) return false;
  if (rule.source && record.source !== rule.source) return false;
  if (rule.direction && record.direction !== rule.direction) return false;
  const keyword = normalize(rule.keyword);
  if (!keyword) return false;
  const text = normalize(fieldValue(record, rule.field));
  if (!text) return false;
  // 默认完全相等：给「王」打标记不能误伤「老王商店」。
  // 只有显式 match:'contains' 的规则才做包含匹配（当前 UI 不创建这种规则）。
  return rule.match === 'contains' ? text.includes(keyword) : text === keyword;
}

export function matchCategoryRule(record, rules = []) {
  for (const rule of rules) {
    if (ruleMatches(record, rule)) return rule;
  }
  return null;
}

export function applyCategoryRules(records, rules = []) {
  if (!records || !records.length || !rules.length) return records;
  let changed = false;
  const out = records.map((rec) => {
    const rule = matchCategoryRule(rec, rules);
    if (!rule) return rec;
    const { target, categoryChanged, tags, tagsChanged } = effectOf(rec, rule);
    if (!categoryChanged && !tagsChanged) return rec;
    changed = true;
    const next = { ...rec, categoryRule: rule.id };
    if (categoryChanged) {
      next.category = target.category;
      next.categoryId = target.categoryId;
      next.subcategory = target.subcategory;
    }
    // 标签是合并：同一商户的规则不能把这一笔自己的标签冲掉
    if (tagsChanged) next.tags = tags;
    return next;
  });
  if (!changed) return records;

  // 原单分类变了，已配对的退款要跟着更新，否则“关闭退款冲减”时会按旧分类判断。
  const byKey = new Map(out.map((rec) => [`${rec.source}:${rec.id}`, rec]));
  let remapped = false;
  const linked = out.map((rec) => {
    if (!rec.isRefund || !rec.refundOfId) return rec;
    const original = byKey.get(`${rec.source}:${rec.refundOfId}`);
    if (!original || original.category === rec.refundOfCategory) return rec;
    remapped = true;
    return {
      ...rec,
      refundOfCategory: original.category,
      refundOfCategoryId: original.categoryId,
    };
  });
  return remapped ? linked : out;
}

export function countRuleMatches(records, keywordOrRule) {
  const rule = typeof keywordOrRule === 'string' ? { keyword: keywordOrRule } : keywordOrRule;
  if (!rule || !normalize(rule.keyword) || !records) return 0;
  let count = 0;
  for (const rec of records) if (ruleMatches(rec, rule)) count++;
  return count;
}

// 给界面用：这条规则会改几笔（分类变了或会补标签）、其中多少笔会跨过“不计收支”边界。
export function ruleImpact(records, rule) {
  let count = 0;
  let neutralToCounted = 0;
  let countedToNeutral = 0;
  if (!records || !rule) return { count, neutralToCounted, countedToNeutral };
  for (const rec of records) {
    if (!ruleMatches(rec, rule)) continue;
    const { target, categoryChanged, tagsChanged } = effectOf(rec, rule);
    if (!categoryChanged && !tagsChanged) continue;
    count++;
    if (!categoryChanged) continue;
    const wasNeutral = isNeutralCategory(rec.category);
    const willNeutral = isNeutralCategory(target.category);
    if (wasNeutral && !willNeutral) neutralToCounted++;
    if (!wasNeutral && willNeutral) countedToNeutral++;
  }
  return { count, neutralToCounted, countedToNeutral };
}

// 同一个关键字只保留一条；新规则排最前，保证后标的人优先命中。
// tags 不传时沿用旧规则的标签：改分类不该把工资/房租这些标签弄丢。
export function upsertRule(rules = [], { keyword, category, subcategory, field, match, source, direction, tags } = {}, id = '') {
  const clean = String(keyword || '').trim();
  const key = normalize(clean);
  const existing = rules.find((rule) => normalize(rule.keyword) === key);
  const incomingTags = Array.isArray(tags) ? tagsOf({ tags }) : null;
  const tagList = incomingTags || tagsOf(existing);
  if (!clean || (!category && !tagList.length)) return rules;
  const rest = rules.filter((rule) => normalize(rule.keyword) !== key);
  const next = { id: id || nextId(), keyword: clean };
  if (category) next.category = category;
  if (subcategory) next.subcategory = String(subcategory).trim().slice(0, 12);
  if (tagList.length) next.tags = tagList;
  if (field && field !== 'counterparty') next.field = field;
  if (match && match !== 'contains') next.match = match;
  if (source) next.source = source;
  if (direction) next.direction = direction;
  return [next, ...rest];
}

export function removeRuleById(rules = [], id = '') {
  return rules.filter((rule) => rule.id !== id);
}

// 本机规则读取：非法分类/空关键字丢掉；标签去重后保留，刷新不能丢
export function normalizeRules(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter(
      (rule) =>
        rule &&
        typeof rule === 'object' &&
        typeof rule.keyword === 'string' &&
        rule.keyword.trim() &&
        isKnownCategory(rule.category),
    )
    .map((rule, index) => {
      const target = normalizeCategory(rule.category);
      const next = {
        id: typeof rule.id === 'string' && rule.id ? rule.id : `saved-${index}`,
        keyword: rule.keyword.trim(),
        category: target.name,
      };
      const subcategory = String(rule.subcategory || '').trim() || target.legacySub || '';
      if (subcategory) next.subcategory = subcategory;
      const tags = tagsOf(rule);
      if (tags.length) next.tags = tags;
      for (const key of ['field', 'match', 'source', 'direction']) {
        if (rule[key]) next[key] = rule[key];
      }
      return next;
    });
}