<script setup>
import { computed } from 'vue';
import StatsCard from '@/components/layout/StatsCard.vue';
import BaseChart from './BaseChart.vue';
import RankTable from '@/components/tables/RankTable.vue';
import { hourOption } from '@/utils/chartOptions.js';
import { fmtMoney } from '@/utils/format.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
});

const option = computed(() => hourOption(props.rows));
const empty = computed(() => !props.rows.some((row) => row.count > 0));
const peak = computed(() =>
  props.rows.reduce((max, row) => (row.amount > max.amount ? row : max), props.rows[0] || { amount: 0 }),
);

const note = computed(() => {
  if (empty.value || !peak.value.count) return '';
  const share = Math.round(peak.value.share * 100);
  return `一天里${peak.value.name}花得最多，共 ${fmtMoney(peak.value.amount)}（占 ${share}%），平均每笔 ${fmtMoney(peak.value.avg)}。`;
});
</script>

<template>
  <StatsCard
    title="一天里几点最花钱"
    hint="微信、支付宝的流水带时间；银行流水只到日期，不在这算"
    :empty="empty"
  >
    <template #table>
      <RankTable name-label="时段" :rows="rows" :total="total" show-avg />
    </template>
    <template #chart>
      <BaseChart :option="option" height="240px" />
      <p class="chart-note">{{ note }}</p>
    </template>
  </StatsCard>
</template>