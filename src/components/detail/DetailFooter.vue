<script setup>
import { fmtMoney } from '../../utils/format.js';

const props = defineProps({
  count: { type: Number, default: 0 },
  recordsTotal: { type: Number, default: 0 },
  income: { type: Number, default: 0 },
  expense: { type: Number, default: 0 },
  balance: { type: Number, default: 0 },
});
const emit = defineEmits(['export']);
</script>

<template>
  <div class="detail-footer">
    <div class="settle-stats">
      <span class="settle-count">
        共 {{ props.count }} 笔<template v-if="props.count !== props.recordsTotal">（从 {{ props.recordsTotal }} 笔里筛出）</template>
      </span>
      <span class="settle-item">收入 <b class="tone-income">{{ fmtMoney(props.income) }}</b></span>
      <span class="settle-item">支出 <b class="tone-expense">{{ fmtMoney(props.expense) }}</b></span>
      <span class="settle-item">结余 <b>{{ fmtMoney(props.balance) }}</b></span>
    </div>
    <div class="settle-actions">
      <span class="settle-hint">导出的是当前筛选结果</span>
      <button type="button" class="btn btn-primary" @click="emit('export', 'xlsx')">导出 Excel</button>
      <button type="button" class="btn" @click="emit('export', 'csv')">导出 CSV</button>
    </div>
  </div>
</template>