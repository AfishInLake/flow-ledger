<script setup>
import SectionCard from '@/components/layout/SectionCard.vue';

defineProps({
  title: { type: String, required: true },
  hint: { type: String, default: '' },
});
</script>

<template>
  <SectionCard :title="title" :hint="hint">
    <slot />
  </SectionCard>
</template>