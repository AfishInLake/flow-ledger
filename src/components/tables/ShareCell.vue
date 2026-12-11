<script setup>
import { computed } from 'vue';

const props = defineProps({
  value: { type: Number, default: 0 },
  tone: { type: String, default: 'brand' },
});

const percent = computed(() => `${(props.value * 100).toFixed(1)}%`);
const width = computed(() => `${Math.min(100, Math.max(0, props.value * 100)).toFixed(1)}%`);
</script>

<template>
  <span class="share-cell">
    <span class="share-track"><i class="share-fill" :class="tone" :style="{ width }" /></span>
    <b class="share-num">{{ percent }}</b>
  </span>
</template>