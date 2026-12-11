// 交易级覆盖：按“来源:单号”记住某笔是否计入个人支出、标签和分类。
// 账单重导入后单号不变，所以覆盖仍然生效。
import { normalizeCategory } from './taxonomy.js';

export const recordKey = (rec) => `${rec?.source || ''}:${rec?.id || ''}`;

export function applyOverrides(records, overrides = {}) {
  if (!records || !records.length) return records;
  const table = overrides instanceof Map ? overrides : new Map(Object.entries(overrides || {}));
  if (!table.size) return records;
  let changed = false;
  let categoryChanged = false;
  const out = records.map((rec) => {
    const patch = table.get(recordKey(rec));
    if (!patch) return rec;
    const next = { ...rec };
    if (patch.exclude === true) next.excludedFromSpend = true;
    else if (patch.exclude === false) delete next.excludedFromSpend;
    if (patch.category) {
      const target = normalizeCategory(patch.category);
      next.category = target.name;
      next.categoryId = target.id;
      next.subcategory = String(patch.subcategory || '').trim() || target.legacySub || '';
      if (target.name !== rec.category || next.subcategory !== (rec.subcategory || '')) categoryChanged = true;
    } else if (patch.subcategory !== undefined) {
      next.subcategory = String(patch.subcategory || '').trim();
    }
    if (Array.isArray(patch.tags)) next.tags = [...patch.tags];
    if (typeof patch.note === 'string') next.note = patch.note;
    changed = true;
    return next;
  });
  if (!changed) return records;
  if (!categoryChanged) return out;

  // 原单分类变了，已配对的退款要跟着更新 refundOfCategory：
  // 否则“关闭退款冲减”时 refundIncomeOf 会按旧分类判断，转账↔消费互换后对不上账。
  const byKey = new Map(out.map((rec) => [recordKey(rec), rec]));
  let remapped = false;
  const linked = out.map((rec) => {
    if (!rec.isRefund || !rec.refundOfId) return rec;
    const original = byKey.get(`${rec.source || ''}:${rec.refundOfId}`);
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
