<script setup>
import { computed } from 'vue';
import StatsCard from '@/components/layout/StatsCard.vue';
import BaseChart from './BaseChart.vue';
import MonthTable from '@/components/tables/MonthTable.vue';
import { monthlyOption } from '@/utils/chartOptions.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
});

const option = computed(() => monthlyOption(props.rows));
</script>

<template>
  <StatsCard title="每月收支" hint="每个月花了多少、又剩下多少" :empty="!rows.length">
    <template #table>
      <MonthTable :rows="rows" />
    </template>
    <template #chart>
      <BaseChart :option="option" height="280px" />
    </template>
  </StatsCard>
</template>