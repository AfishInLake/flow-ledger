<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import StatsCard from '@/components/layout/StatsCard.vue';
import BaseChart from './BaseChart.vue';
import DailyCategoryTable from '@/components/tables/DailyCategoryTable.vue';
import { dailyStackOption } from '@/utils/chartOptions.js';
import { fmtMoney } from '@/utils/format.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
  categories: { type: Array, default: () => [] },
});

// 手机屏幕窄，一次少看几天才看得清柱子
const narrow = ref(false);
const syncWidth = () => {
  narrow.value = window.innerWidth < 720;
};
onMounted(() => {
  syncWidth();
  window.addEventListener('resize', syncWidth);
});
onBeforeUnmount(() => window.removeEventListener('resize', syncWidth));

const option = computed(() =>
  dailyStackOption(props.rows, props.categories, { window: narrow.value ? 14 : 30 }),
);

const note = computed(() => {
  const rows = props.rows;
  if (!rows.length) return '';
  const recent = rows.slice(-30);
  const total = recent.reduce((sum, row) => sum + row.total, 0);
  const avg = total / recent.length;
  const peak = rows.reduce((max, row) => (row.total > max.total ? row : max), rows[0]);
  const topPart = Object.entries(peak.parts).sort((a, b) => b[1] - a[1])[0];
  const peakText = topPart
    ? `花得最多的一天是 ${peak.date}，${fmtMoney(peak.total)}，主要是${topPart[0]}（${fmtMoney(topPart[1])}）`
    : `花得最多的一天是 ${peak.date}，${fmtMoney(peak.total)}`;
  return `最近 ${recent.length} 天平均每天 ${fmtMoney(avg)}；${peakText}。`;
});
</script>

<template>
  <StatsCard
    title="每天花在什么地方"
    hint="一根柱子是一天，颜色代表分类；拖动下方滑块看更早的日子"
    :empty="!rows.length"
  >
    <template #table>
      <DailyCategoryTable :rows="rows" :categories="categories" />
    </template>
    <template #chart>
      <BaseChart :option="option" height="330px" />
    </template>
    <template #note>
      <p v-if="note" class="chart-note">{{ note }}</p>
    </template>
  </StatsCard>
</template>