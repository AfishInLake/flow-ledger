<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { initChart } from '../../lib/echarts.js';

const props = defineProps({
  option: { type: Object, required: true },
  height: { type: String, default: '280px' },
});
const emit = defineEmits(['pick']);

const el = ref(null);
let chart = null;
let observer = null;

onMounted(() => {
  chart = initChart(el.value);
  chart.setOption(props.option);
  chart.on('click', (params) => emit('pick', params.name));
  observer = new ResizeObserver(() => chart && chart.resize());
  observer.observe(el.value);
});

watch(
  () => props.option,
  (option) => {
    if (chart) chart.setOption(option, true);
  },
  { deep: true },
);

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
  chart?.dispose();
  chart = null;
});
</script>

<template>
  <div ref="el" class="chart" :style="{ height }"></div>
</template>