<script setup>
import { computed } from 'vue';
import StatsCard from '@/components/layout/StatsCard.vue';
import BaseChart from '@/components/charts/BaseChart.vue';
import RankTable from '@/components/tables/RankTable.vue';
import { weekdayOption } from '@/utils/chartOptions.js';
import { fmtMoney } from '@/utils/format.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
});

const option = computed(() => weekdayOption(props.rows));

const top = computed(() => {
  if (!props.rows.length) return null;
  return props.rows.reduce((max, row) => (row.amount > max.amount ? row : max), props.rows[0]);
});

const note = computed(() => {
  if (!top.value || !top.value.amount) return '这段时间还没有可统计的支出。';
  const share = (top.value.share * 100).toFixed(1);
  return `一周里 ${top.value.name} 花得最多，共 ${fmtMoney(top.value.amount)}（占 ${share}%），平均每笔 ${fmtMoney(top.value.avg)}。`;
});
</script>

<template>
  <StatsCard
    title="一周里哪天最花钱"
    hint="把这段时间的支出按周一到周日分开加总"
    :empty="!top || !top.amount"
  >
    <template #table>
      <RankTable
        name-label="星期"
        :rows="rows"
        :ranked="false"
        :top-name="top ? top.name : ''"
        :total="total"
        show-avg
      />
      <p class="stat-note">{{ note }}</p>
    </template>
    <template #chart>
      <BaseChart :option="option" height="260px" />
      <p class="chart-note">{{ note }}</p>
    </template>
  </StatsCard>
</template>