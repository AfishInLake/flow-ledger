// overrides 存档的校验/归一化：localStorage 里的旧数据、手改数据都可能带脏值，
// 读出来先过一遍这里，保证下游只拿到合法字段。
import { isKnownCategory, normalizeCategory } from './taxonomy.js';

export const OVERRIDES_VERSION = 1;

function cleanOverride(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out = {};
  if (typeof value.exclude === 'boolean') out.exclude = value.exclude;
  if (typeof value.category === 'string' && isKnownCategory(value.category)) {
    const target = normalizeCategory(value.category);
    out.category = target.name;
    const sub = typeof value.subcategory === 'string' ? value.subcategory.trim().slice(0, 12) : '';
    const subcategory = sub || target.legacySub || '';
    if (subcategory) out.subcategory = subcategory;
  } else if (typeof value.subcategory === 'string' && value.subcategory.trim()) {
    out.subcategory = value.subcategory.trim().slice(0, 12);
  }
  if (Array.isArray(value.tags)) {
    out.tags = value.tags.filter((tag) => typeof tag === 'string' && tag.trim()).map((tag) => tag.trim().slice(0, 12));
  }
  if (typeof value.note === 'string') out.note = value.note.trim().slice(0, 200);
  return out;
}

export function normalizeOverrides(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return { v: OVERRIDES_VERSION, items: {} };
    }
  }
  if (!data || typeof data !== 'object' || !data.items || typeof data.items !== 'object' || Array.isArray(data.items)) {
    return { v: OVERRIDES_VERSION, items: {} };
  }
  const items = {};
  for (const [key, value] of Object.entries(data.items)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    items[key] = cleanOverride(value);
  }
  return { v: OVERRIDES_VERSION, items };
}
