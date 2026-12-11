import { computed, ref } from 'vue';
import {
  addSubcategory,
  normalizeTaxonomy,
  removeSubcategory,
  renameSubcategory,
  setBucket,
  DEFAULT_BUCKETS,
  DEFAULT_SUBCATEGORIES,
} from '../lib/taxonomy.js';

const LS_KEY = 'flow-ledger:taxonomy';

function read() {
  try {
    // 存进去的是 JSON 字符串，读回来要先解包，否则自定义小类重启后会掉回默认值
    return normalizeTaxonomy(JSON.parse(localStorage.getItem(LS_KEY) || 'null'));
  } catch {
    return normalizeTaxonomy(null);
  }
}

export function useTaxonomy() {
  const store = ref(read());
  const taxonomy = computed(() => store.value);

  function persist() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(store.value));
    } catch {
      /* 无痕模式只保留内存 */
    }
  }

  function commit(next) {
    store.value = normalizeTaxonomy(next);
    persist();
  }

  function add(groupId, name) {
    commit(addSubcategory(store.value, groupId, name));
  }

  function remove(groupId, name) {
    commit(removeSubcategory(store.value, groupId, name));
  }

  function rename(groupId, from, to) {
    commit(renameSubcategory(store.value, groupId, from, to));
  }

  function setBucketGroup(name, groupId) {
    commit(setBucket(store.value, name, groupId));
  }

  function reset() {
    store.value = normalizeTaxonomy({ subcategories: DEFAULT_SUBCATEGORIES, buckets: DEFAULT_BUCKETS });
    persist();
  }

  return { taxonomy, add, remove, rename, setBucketGroup, reset };
}