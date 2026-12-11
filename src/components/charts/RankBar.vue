<script setup>
import { computed } from 'vue';
import StatsCard from '@/components/layout/StatsCard.vue';
import BaseChart from './BaseChart.vue';
import RankTable from '@/components/tables/RankTable.vue';
import { rankOption } from '@/utils/chartOptions.js';

const props = defineProps({
  title: { type: String, required: true },
  hint: { type: String, default: '' },
  rows: { type: Array, default: () => [] },
  color: { type: String, default: '#A85A4E' },
  pickable: { type: Boolean, default: false },
  nameLabel: { type: String, default: '名称' },
  showAvg: { type: Boolean, default: false },
  total: { type: Number, default: 0 },
  actionLabel: { type: String, default: '' },
});
const emit = defineEmits(['pick', 'action']);

const option = computed(() => rankOption(props.rows, { color: props.color }));
const height = computed(() => `${Math.max(200, props.rows.length * 26 + 24)}px`);

function onPick(name) {
  if (props.pickable) emit('pick', name);
}
</script>

<template>
  <StatsCard :title="title" :hint="hint" :empty="!rows.length">
    <template #table>
      <RankTable
        :name-label="nameLabel"
        :rows="rows"
        :pickable="pickable"
        :show-avg="showAvg"
        :total="total"
        :action-label="actionLabel"
        @pick="onPick"
        @action="emit('action', $event)"
      />
    </template>
    <template #chart>
      <BaseChart :option="option" :height="height" @pick="onPick" />
    </template>
  </StatsCard>
</template>