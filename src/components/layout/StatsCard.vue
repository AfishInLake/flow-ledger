<script setup>
import SectionCard from '@/components/layout/SectionCard.vue';
import EmptyState from '@/components/feedback/EmptyState.vue';
import { useViewMode } from '@/composables/useViewMode.js';

defineProps({
  title: { type: String, required: true },
  hint: { type: String, default: '' },
  empty: { type: Boolean, default: false },
});

const { view } = useViewMode();
</script>

<template>
  <SectionCard :title="title" :hint="hint">
    <EmptyState v-if="empty" />
    <slot v-else-if="view === 'table'" name="table" />
    <slot v-else name="chart" />
    <slot name="note" />
  </SectionCard>
</template>