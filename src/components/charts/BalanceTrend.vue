<script setup>
import { computed } from 'vue';
import ChartCard from './ChartCard.vue';
import BaseChart from './BaseChart.vue';
import EmptyState from '@/components/feedback/EmptyState.vue';
import { balanceOption } from '@/utils/chartOptions.js';
import { fmtMoney } from '@/utils/format.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
});

const option = computed(() => balanceOption(props.rows));

const note = computed(() => {
  const rows = props.rows;
  if (!rows.length) return '';
  const last = rows[rows.length - 1];
  const peak = rows.reduce((max, row) => (row.balance > max.balance ? row : max), rows[0]);
  const low = rows.reduce((min, row) => (row.balance < min.balance ? row : min), rows[0]);
  return `期末余额 ${fmtMoney(last.balance)}（${last.date}）；区间最高 ${fmtMoney(peak.balance)}，最低 ${fmtMoney(low.balance)}。`;
});
</script>

<template>
  <ChartCard title="卡里还剩多少" hint="几张卡的联机余额按天相加">
    <EmptyState v-if="!rows.length" text="这段时间没有余额记录" />
    <BaseChart v-else :option="option" height="240px" />
    <p v-if="note" class="chart-note">{{ note }}</p>
  </ChartCard>
</template>