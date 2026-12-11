<script setup>
import RankBar from './RankBar.vue';

defineProps({
  rows: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
});
const emit = defineEmits(['mark']);
</script>

<template>
  <RankBar
    title="花钱最多的对方"
    hint="按支出金额排序，最多显示 20 个；点「标记」改分类"
    name-label="对方"
    :rows="rows"
    :total="total"
    color="#9A9184"
    action-label="标记"
    @action="emit('mark', $event)"
  />
</template>