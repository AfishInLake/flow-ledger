<script setup>
import { computed } from 'vue';
import StatsCard from '@/components/layout/StatsCard.vue';
import BaseChart from './BaseChart.vue';
import RankTable from '@/components/tables/RankTable.vue';
import { bucketOption } from '@/utils/chartOptions.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
});

const option = computed(() => bucketOption(props.rows));
const empty = computed(() => !props.rows.some((row) => row.count > 0));

const note = computed(() => {
  if (empty.value) return '';
  const small = props.rows.slice(0, 3);
  const big = props.rows.slice(4);
  const countPct = Math.round(small.reduce((sum, row) => sum + row.countShare, 0) * 100);
  const smallPct = Math.round(small.reduce((sum, row) => sum + row.share, 0) * 100);
  const bigPct = Math.round(big.reduce((sum, row) => sum + row.share, 0) * 100);
  return `100 元以下的小笔占了 ${countPct}% 的笔数，金额只占 ${smallPct}%；300 元以上的大笔占了 ${bigPct}% 的支出。`;
});
</script>

<template>
  <StatsCard title="单笔都多大" hint="把每笔按金额分档，看是零碎小笔多还是偶尔几笔大的" :empty="empty">
    <template #table>
      <RankTable name-label="金额区间" :rows="rows" :total="total" show-avg />
    </template>
    <template #chart>
      <BaseChart :option="option" height="260px" />
      <p class="chart-note">{{ note }}</p>
    </template>
  </StatsCard>
</template>