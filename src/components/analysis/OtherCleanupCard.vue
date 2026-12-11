<script setup>
import { fmtMoney } from '../../utils/format.js';

defineProps({ rows: { type: Array, default: () => [] } });
const emit = defineEmits(['mark']);
</script>

<template>
  <section v-if="rows.length" class="card">
    <div class="section-head"><h2>其他待归类</h2><span class="hint">点“标记”给这个对方定一个分类</span></div>
    <ul class="cleanup-list">
      <li v-for="row in rows" :key="row.name" class="cleanup-item">
        <span class="cleanup-name" :title="row.name">{{ row.name }}</span>
        <span class="cleanup-count">{{ row.count }} 笔</span>
        <strong>{{ fmtMoney(row.amount) }}</strong>
        <button type="button" class="btn btn-ghost" @click="emit('mark', row)">标记</button>
      </li>
    </ul>
  </section>
</template>