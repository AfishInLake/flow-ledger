import { ref } from 'vue';
import { normalizeCategory } from '../lib/taxonomy.js';
import { normalizeRules, removeRuleById, upsertRule } from '../lib/categoryRules.js';

const LS_KEY = 'flow-ledger:category-rules';

function loadRules() {
  try {
    return normalizeRules(JSON.parse(localStorage.getItem(LS_KEY) || '[]'));
  } catch {
    return [];
  }
}

function persist(rules) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(rules));
  } catch {
    /* 无痕模式或存储被禁用时只保留在内存里 */
  }
}

export function useCategoryRules() {
  const rules = ref(loadRules());

  function commit(next) {
    rules.value = next;
    persist(next);
  }

  // replaceId：从已有标记改关键字时，把旧规则一起换掉，避免留下两条重叠规则
  function addRule(keyword, category, replaceId = '', extra = {}) {
    const base = replaceId ? removeRuleById(rules.value, replaceId) : rules.value;
    commit(upsertRule(base, { keyword, category, ...extra }));
  }

  function removeRule(id) {
    commit(removeRuleById(rules.value, id));
  }

  function renameSubcategory(groupId, from, to) {
    commit(
      rules.value.map((rule) => {
        if (rule.subcategory !== from || normalizeCategory(rule.category).id !== groupId) return rule;
        return { ...rule, subcategory: to };
      }),
    );
  }

  function clearRules() {
    commit([]);
  }

  return { rules, addRule, removeRule, renameSubcategory, clearRules };
}