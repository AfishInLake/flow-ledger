import { computed, ref } from 'vue';
import { normalizeOverrides, OVERRIDES_VERSION } from '../lib/overridesStore.js';
import { normalizeCategory } from '../lib/taxonomy.js';

const LS_KEY = 'flow-ledger:overrides';

function read() {
  try {
    return normalizeOverrides(localStorage.getItem(LS_KEY));
  } catch {
    return normalizeOverrides(null);
  }
}

export function useOverrides() {
  const store = ref(read());
  const overrides = computed(() => store.value);

  function persist() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(store.value));
    } catch {
      /* 无痕模式只保留内存 */
    }
  }

  function setOverride(key, patch) {
    const current = store.value.items[key] || {};
    const next = { ...current };
    if (patch.exclude !== undefined) next.exclude = patch.exclude;
    if (patch.category !== undefined) {
      next.category = patch.category;
      if (patch.subcategory === undefined) delete next.subcategory;
    }
    if (patch.subcategory !== undefined) next.subcategory = patch.subcategory;
    // 标签、备注按“替换”处理：空数组/空串表示清掉这一项，不留下空壳条目。
    if (Array.isArray(patch.tags)) {
      if (patch.tags.length) next.tags = patch.tags;
      else delete next.tags;
    }
    if (typeof patch.note === 'string') {
      const note = patch.note.trim();
      if (note) next.note = note;
      else delete next.note;
    }
    // 非数组/非字符串的脏值交给 normalizeOverrides 清掉，避免字符串被拆成标签。
    const cleaned = normalizeOverrides({ v: OVERRIDES_VERSION, items: { [key]: next } }).items[key];
    const items = { ...store.value.items };
    if (cleaned && Object.keys(cleaned).length) items[key] = cleaned;
    else delete items[key];
    store.value = { v: OVERRIDES_VERSION, items };
    persist();
  }

  function removeOverride(key) {
    const items = { ...store.value.items };
    delete items[key];
    store.value = { v: OVERRIDES_VERSION, items };
    persist();
  }

  function renameSubcategory(groupId, from, to) {
    const items = {};
    for (const [key, value] of Object.entries(store.value.items)) {
      const next = { ...value };
      if (value.subcategory === from && normalizeCategory(value.category).id === groupId) next.subcategory = to;
      if (Object.keys(next).length) items[key] = next;
    }
    store.value = { v: OVERRIDES_VERSION, items };
    persist();
  }

  function removeTag(tag) {
    const items = {};
    for (const [key, value] of Object.entries(store.value.items)) {
      const tags = (value.tags || []).filter((item) => item !== tag);
      const next = { ...value };
      if (tags.length) next.tags = tags;
      else delete next.tags;
      if (Object.keys(next).length) items[key] = next;
    }
    store.value = { v: OVERRIDES_VERSION, items };
    persist();
  }

  function clearAll() {
    store.value = { v: OVERRIDES_VERSION, items: {} };
    persist();
  }

  return { overrides, setOverride, removeOverride, renameSubcategory, removeTag, clearAll };
}