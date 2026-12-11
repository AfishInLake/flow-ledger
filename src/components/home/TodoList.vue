<script setup>
import { fmtMoney } from '../../utils/format.js';

defineProps({ items: { type: Array, default: () => [] } });
const emit = defineEmits(['go']);
</script>

<template>
  <section v-if="items.length" class="card todo-card">
    <div class="section-head"><h2>待处理</h2><span class="hint">点一下直接去处理</span></div>
    <ul class="todo-list">
      <li v-for="item in items" :key="item.key" class="todo-row">
        <button type="button" class="todo-item" @click="emit('go', item.action)">
          <span class="todo-dot" :class="item.tone" aria-hidden="true"></span>
          <span class="todo-label">{{ item.label }}</span>
          <span class="todo-count">{{ item.count }} 笔</span>
          <strong class="todo-amount">{{ item.amount ? fmtMoney(item.amount) : '' }}</strong>
          <span class="todo-arrow" aria-hidden="true">›</span>
        </button>
      </li>
    </ul>
  </section>
</template>