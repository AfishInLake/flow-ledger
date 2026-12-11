<script setup>
defineProps({
  title: { type: String, required: true },
  hint: { type: String, default: '' },
});
</script>

<template>
  <section class="card">
    <div class="section-head">
      <h2>{{ title }}</h2>
      <span v-if="hint" class="hint">{{ hint }}</span>
    </div>
    <slot />
  </section>
</template>