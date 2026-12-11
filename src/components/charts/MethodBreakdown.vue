<script setup>
import { computed } from 'vue';
import StatsCard from '@/components/layout/StatsCard.vue';
import BaseChart from './BaseChart.vue';
import RankTable from '@/components/tables/RankTable.vue';
import { methodPieOption } from '@/utils/chartOptions.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
});

const option = computed(() => methodPieOption(props.rows));
</script>

<template>
  <StatsCard title="钱从哪个账户出去" hint="同一张卡、同一个余额，花了多少一目了然" :empty="!rows.length">
    <template #table>
      <RankTable name-label="账户" :rows="rows" :total="total" />
    </template>
    <template #chart>
      <BaseChart :option="option" height="260px" />
    </template>
  </StatsCard>
</template>