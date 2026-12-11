<script setup>
defineProps({
  options: { type: Array, default: () => [] },
});
const ledger = defineModel({ type: String, default: 'wallet' });
</script>

<template>
  <div class="ledger-switch" role="tablist" aria-label="切换账本">
    <button
      v-for="item in options"
      :key="item.value"
      type="button"
      role="tab"
      class="ledger-btn"
      :class="{ active: ledger === item.value }"
      :aria-selected="ledger === item.value"
      @click="ledger = item.value"
    >
      <span class="ledger-name">{{ item.label }}</span>
      <span class="ledger-meta">{{ item.sources }} · {{ item.count }} 笔</span>
    </button>
  </div>
</template>