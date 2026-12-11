<script setup>
import { computed } from 'vue';
import ChartCard from './ChartCard.vue';
import BaseChart from './BaseChart.vue';
import EmptyState from '@/components/feedback/EmptyState.vue';
import { dailyOption } from '@/utils/chartOptions.js';
import { fmtMoney } from '@/utils/format.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
});

const option = computed(() => dailyOption(props.rows));

const note = computed(() => {
  const rows = props.rows;
  if (!rows.length) return '';
  const peak = rows.reduce((max, row) => (row.expense > max.expense ? row : max), rows[0]);
  const last7 = rows.slice(-7);
  const avg7 = last7.reduce((sum, row) => sum + row.expense, 0) / last7.length;
  const heavy = rows.filter((row) => row.expense > 1000).length;
  const parts = [
    `花得最多的一天是 ${peak.date}，${fmtMoney(peak.expense)}`,
    `最近 7 天平均每天 ${fmtMoney(avg7)}`,
  ];
  if (heavy) parts.push(`有 ${heavy} 天单日超过 ¥1,000`);
  return `${parts.join('；')}。`;
});
</script>

<template>
  <ChartCard title="每天花了多少" hint="柱子是当天支出（深色表示超过 1000 元），细线是 7 天平均">
    <EmptyState v-if="!rows.length" />
    <BaseChart v-else :option="option" height="260px" />
    <p v-if="note" class="chart-note">{{ note }}</p>
  </ChartCard>
</template>