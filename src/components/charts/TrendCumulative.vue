<script setup>
import { computed } from 'vue';
import ChartCard from './ChartCard.vue';
import BaseChart from './BaseChart.vue';
import EmptyState from '@/components/feedback/EmptyState.vue';
import { cumulativeOption } from '@/utils/chartOptions.js';
import { fmtMoney } from '@/utils/format.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
});

const option = computed(() => cumulativeOption(props.rows));

const note = computed(() => {
  const rows = props.rows;
  if (!rows.length) return '';
  const last = rows[rows.length - 1];
  const low = rows.reduce((min, row) => (row.value < min.value ? row : min), rows[0]);
  if (low.date === last.date) return `到现在一共累计 ${fmtMoney(last.value)}，也是这段时间的最低点。`;
  return `到现在一共累计 ${fmtMoney(last.value)}；中途最低点是 ${low.date} 的 ${fmtMoney(low.value)}。`;
});
</script>

<template>
  <ChartCard title="钱是慢慢变多还是变少" hint="每天的收入减支出，一路累加起来；往下走＝在花老本">
    <EmptyState v-if="!rows.length" />
    <BaseChart v-else :option="option" height="240px" />
    <p v-if="note" class="chart-note">{{ note }}</p>
  </ChartCard>
</template>