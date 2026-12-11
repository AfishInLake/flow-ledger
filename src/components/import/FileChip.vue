<script setup>
defineProps({
  group: { type: Object, required: true },
  removable: { type: Boolean, default: false },
});
defineEmits(['remove']);
</script>

<template>
  <span class="chip">
    <b>{{ group.meta.sourceLabel }}</b>
    <span>{{ group.records.length }} 笔</span>
    <span class="chip-file" :title="group.fileName">{{ group.fileName }}</span>
    <button v-if="removable" type="button" class="chip-x" aria-label="移除这份账单" @click="$emit('remove')">
      ×
    </button>
  </span>
</template>