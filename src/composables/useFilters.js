import { computed, ref } from 'vue';
import { filterRecords } from '../lib/stats.js';

export function useFilters(records) {
  const keyword = ref('');
  const source = ref('');
  const direction = ref('');
  const category = ref('');
  const from = ref('');
  const to = ref('');
  const min = ref('');
  const max = ref('');
  const tags = ref('');
  const exclude = ref('');
  const refundUnmatched = ref(false);

  const sortKey = ref('time');
  const sortDir = ref('desc');

  const filters = computed(() => ({
    keyword: keyword.value.trim(),
    source: source.value,
    direction: direction.value,
    category: category.value,
    from: from.value,
    to: to.value,
    min: min.value === '' ? null : Number(min.value),
    max: max.value === '' ? null : Number(max.value),
    tags: tags.value,
    exclude: exclude.value,
    refundUnmatched: refundUnmatched.value,
  }));

  const filtered = computed(() => {
    const rows = filterRecords(records.value, filters.value);
    const dir = sortDir.value === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) =>
      sortKey.value === 'amount' ? (a.amount - b.amount) * dir : (a.time - b.time) * dir,
    );
  });

  const categories = computed(() =>
    [...new Set(records.value.map((rec) => rec.category))].sort((a, b) => a.localeCompare(b, 'zh-CN')),
  );

  function toggleSort(key) {
    if (sortKey.value === key) sortDir.value = sortDir.value === 'desc' ? 'asc' : 'desc';
    else {
      sortKey.value = key;
      sortDir.value = 'desc';
    }
  }

  function resetFilters() {
    keyword.value = '';
    source.value = '';
    direction.value = '';
    category.value = '';
    from.value = '';
    to.value = '';
    min.value = '';
    max.value = '';
    tags.value = '';
    exclude.value = '';
    refundUnmatched.value = false;
  }

  return {
    keyword,
    source,
    direction,
    category,
    from,
    to,
    min,
    max,
    tags,
    exclude,
    refundUnmatched,
    sortKey,
    sortDir,
    filtered,
    categories,
    toggleSort,
    resetFilters,
  };
}