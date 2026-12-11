<script setup>
import { computed } from 'vue';
import StatsCard from '@/components/layout/StatsCard.vue';
import BaseChart from '@/components/charts/BaseChart.vue';
import { bigBarsOption } from '@/utils/chartOptions.js';
import { fmtMoney } from '@/utils/format.js';
import { fmtDay } from '@/lib/period.js';

const props = defineProps({
  expense: { type: Array, default: () => [] },
  income: { type: Array, default: () => [] },
});

const expenseOption = computed(() => bigBarsOption(props.expense));
const incomeOption = computed(() => bigBarsOption(props.income, { color: '#3E6B53' }));
const height = computed(
  () => `${Math.max(170, Math.max(props.expense.length, props.income.length) * 34 + 16)}px`,
);
</script>

<template>
  <StatsCard title="大额收支" hint="按单笔金额排序" :empty="!expense.length && !income.length">
    <template #table>
      <div class="top-flows">
        <div>
          <h3 class="flow-title">支出</h3>
          <p v-if="!expense.length" class="stat-note">没有支出</p>
          <ol v-else class="big-list">
            <li v-for="(row, index) in expense" :key="`e-${row.id}-${index}`" class="big-item">
              <span class="big-rank">{{ index + 1 }}</span>
              <div class="big-main">
                <b>{{ row.counterparty || '未知对方' }}</b>
                <small>{{ row.category }} · {{ fmtDay(row.time) }}</small>
              </div>
              <span class="big-amount">{{ fmtMoney(row.amount) }}</span>
            </li>
          </ol>
        </div>
        <div>
          <h3 class="flow-title">收入</h3>
          <p v-if="!income.length" class="stat-note">没有收入</p>
          <ol v-else class="big-list">
            <li v-for="(row, index) in income" :key="`i-${row.id}-${index}`" class="big-item">
              <span class="big-rank">{{ index + 1 }}</span>
              <div class="big-main">
                <b>{{ row.counterparty || '未知对方' }}</b>
                <small>{{ row.category }} · {{ fmtDay(row.time) }}</small>
              </div>
              <span class="big-amount tone-income">{{ fmtMoney(row.amount) }}</span>
            </li>
          </ol>
        </div>
      </div>
    </template>
    <template #chart>
      <div class="top-flows">
        <div>
          <h3 class="flow-title">支出</h3>
          <BaseChart v-if="expense.length" :option="expenseOption" :height="height" />
          <p v-else class="stat-note">没有支出</p>
        </div>
        <div>
          <h3 class="flow-title">收入</h3>
          <BaseChart v-if="income.length" :option="incomeOption" :height="height" />
          <p v-else class="stat-note">没有收入</p>
        </div>
      </div>
    </template>
  </StatsCard>
</template>