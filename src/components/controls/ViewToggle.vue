<script setup>
defineProps({
  modelValue: { type: String, default: 'table' },
});
const emit = defineEmits(['update:modelValue']);

const OPTIONS = [
  { value: 'table', label: '表格' },
  { value: 'chart', label: '图表' },
];
</script>

<template>
  <div class="segmented view-toggle" role="group" aria-label="切换表格或图表">
    <button
      v-for="item in OPTIONS"
      :key="item.value"
      type="button"
      class="seg"
      :class="{ active: modelValue === item.value }"
      :aria-pressed="modelValue === item.value"
      @click="emit('update:modelValue', item.value)"
    >
      {{ item.label }}
    </button>
  </div>
</template>