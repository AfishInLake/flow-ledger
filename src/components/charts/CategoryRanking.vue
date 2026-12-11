<script setup>
import RankBar from './RankBar.vue';

defineProps({
  rows: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
});
const emit = defineEmits(['pick']);
</script>

<template>
  <RankBar
    title="钱都花在哪了"
    hint="从多到少排好，点一行直接看这一类的每一笔"
    name-label="分类"
    :rows="rows"
    :total="total"
    show-avg
    pickable
    @pick="emit('pick', $event)"
  />
</template>