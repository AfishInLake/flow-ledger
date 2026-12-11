<script setup>
import { computed } from 'vue';
import ShareCell from './ShareCell.vue';
import { partialMonthLabel } from '../../lib/period.js';
import { fmtMoney } from '../../utils/format.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
});

const sums = computed(() => {
  const base = props.rows.reduce(
    (acc, row) => ({
      expense: acc.expense + row.expense,
      income: acc.income + row.income,
      count: acc.count + row.count,
    }),
    { expense: 0, income: 0, count: 0 },
  );
  return { ...base, balance: base.income - base.expense };
});
</script>

<template>
  <div class="stat-body">
    <table class="stat-table month-table">
      <thead>
        <tr>
          <th>月份</th>
          <th class="num">花了多少</th>
          <th class="share-col">占全部支出</th>
          <th class="num">收入</th>
          <th class="num">剩下多少</th>
          <th class="num col-count">笔数</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.month" class="stat-row">
          <td>
            <div class="stat-name month-name">
              <span class="stat-label">{{ row.label }}</span>
              <small v-if="partialMonthLabel(row)" class="partial-badge">{{ partialMonthLabel(row) }}</small>
            </div>
          </td>
          <td class="num stat-amount">{{ fmtMoney(row.expense) }}</td>
          <td class="share-col"><ShareCell :value="row.share" tone="expense" /></td>
          <td class="num">{{ fmtMoney(row.income) }}</td>
          <td class="num" :class="row.balance >= 0 ? 'pos' : 'neg'">{{ fmtMoney(row.balance) }}</td>
          <td class="num col-count">{{ row.count }}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <td>合计 {{ rows.length }} 个月</td>
          <td class="num">{{ fmtMoney(sums.expense) }}</td>
          <td class="share-col">100%</td>
          <td class="num">{{ fmtMoney(sums.income) }}</td>
          <td class="num" :class="sums.balance >= 0 ? 'pos' : 'neg'">{{ fmtMoney(sums.balance) }}</td>
          <td class="num col-count">{{ sums.count }}</td>
        </tr>
      </tfoot>
    </table>
  </div>
</template>