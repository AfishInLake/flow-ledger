import { ref, watch } from 'vue';

const STORAGE_KEY = 'flow-ledger:view';
const VALID = ['table', 'chart'];

function readSaved() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return VALID.includes(value) ? value : 'table';
  } catch {
    return 'table';
  }
}

// 全站共用一个视图偏好：默认表格（一眼能对上金额），想看趋势再切图表
const view = ref(readSaved());

watch(view, (value) => {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    /* 无痕模式等情况下忽略 */
  }
});

export function useViewMode() {
  return { view };
}