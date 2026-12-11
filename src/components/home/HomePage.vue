<script setup>
import { computed } from 'vue';
import MetricStrip from './MetricStrip.vue';
import TodoList from './TodoList.vue';
import TrendDaily from '@/components/charts/TrendDaily.vue';
import TrendMonthly from '@/components/charts/TrendMonthly.vue';
import BalanceTrend from '@/components/charts/BalanceTrend.vue';
import CategoryRanking from '@/components/charts/CategoryRanking.vue';
import EmptyState from '@/components/feedback/EmptyState.vue';
import { partialMonthLabel } from '@/lib/period.js';
import { fmtMoney, fmtRecordTime } from '@/utils/format.js';

const props = defineProps({
  isBank: { type: Boolean, default: false },
  transfers: { type: String, default: 'none' },
  totals: { type: Object, required: true },
  summary: { type: Object, required: true },
  todos: { type: Array, default: () => [] },
  monthly: { type: Array, default: () => [] },
  daily: { type: Array, default: () => [] },
  categories: { type: Array, default: () => [] },
  recent: { type: Array, default: () => [] },
  balanceSeries: { type: Array, default: () => [] },
  span: { type: Object, default: null },
  audit: { type: Object, default: null },
  caption: { type: String, default: '' },
});
const emit = defineEmits(['todo-go', 'pick-category', 'view-all', 'open-record']);

// 钱包也按账户算：收入/支出把充值、转账、提现都算进去，结余 = 账单里所有进出的净额。
// 生活消费仍是消费视角（不含转账红包；房租/给家人用标签优先、分类兜底）。
const walletMetrics = computed(() => {
  const withTransfers = props.transfers === 'all';
  return [
    { label: '真实收入', value: fmtMoney(props.totals.income), sub: withTransfers ? '含充值、转账收入' : '不含转账红包' },
    { label: '真实支出', value: fmtMoney(props.totals.expense), sub: withTransfers ? '含转账、提现' : '不含转账红包' },
    { label: '真实结余', value: fmtMoney(props.totals.income - props.totals.expense), sub: withTransfers ? '收入 - 支出，含转账' : '收入 - 支出，不含转账' },
    {
      label: '生活消费',
      value: fmtMoney(props.summary.living),
      sub: `房租 ${fmtMoney(props.summary.rent)} · 给家人 ${fmtMoney(props.summary.family)}`,
    },
  ];
});

const bankMetrics = computed(() => {
  // 银行卡默认「都算」：转入算收入、转出算支出，副标题不再写「不含转账」
  const withTransfers = props.transfers === 'all';
  return [
    { label: '真实收入', value: fmtMoney(props.totals.income), sub: withTransfers ? '含工资和转入' : '不含转账红包' },
    { label: '真实结余', value: fmtMoney(props.totals.income - props.totals.expense), sub: withTransfers ? '收入 - 支出，含转账' : '收入 - 支出，不含转账' },
    {
      label: '期初 → 期末',
      value: props.span ? `${fmtMoney(props.span.start)} → ${fmtMoney(props.span.end)}` : '—',
      // 窄屏从两个金额中间折行，箭头跟第二个金额走，别停在行尾
      parts: props.span ? [fmtMoney(props.span.start), fmtMoney(props.span.end)] : null,
      sub: props.span ? spanText(props.span.change) : '',
      range: true,
    },
    { label: '对账', value: props.audit?.ok ? '通过' : (props.audit ? '有断点' : '—'), sub: props.audit?.ok ? `${props.audit.checked} 处连续` : '' },
  ];
});

// 区间多了/少了都从用户视角说：正数就是「多了」，不是「净流入」
function spanText(change) {
  if (Math.abs(change) < 0.005) return '区间持平';
  return change > 0 ? `区间多了 ${fmtMoney(change)}` : `区间少了 ${fmtMoney(-change)}`;
}

const lastMonth = computed(() => props.monthly.at(-1) || null);
// 和月表用同一套四态文案：截至 N 日 / N 日起 / N–M 日 / 仅 N 日，整月不显示
const monthBadge = computed(() => partialMonthLabel(lastMonth.value));

// 首页只放结论：分类 Top5（占比仍按全部支出算）、最近 30 天、最近 5 笔
const topCategories = computed(() => props.categories.slice(0, 5));
const recentDaily = computed(() => props.daily.slice(-30));
const recentRecords = computed(() => props.recent.slice(0, 5));

const dirLabel = { expense: '支出', income: '收入', neutral: '不计入收支' };
function amountSign(row) {
  if (row.direction === 'income') return '+';
  if (row.direction === 'expense') return '−';
  return '';
}
function amountTone(row) {
  if (row.direction === 'income') return 'tone-income';
  if (row.direction === 'expense') return 'tone-expense';
  return '';
}
</script>

<template>
  <div class="home">
    <p class="range-caption">
      {{ caption }}
      <span v-if="monthBadge">· {{ monthBadge }}</span>
    </p>
    <MetricStrip :items="isBank ? bankMetrics : walletMetrics" />
    <TodoList :items="todos" @go="emit('todo-go', $event)" />

    <template v-if="!isBank">
      <TrendDaily :rows="recentDaily" />
      <CategoryRanking :rows="topCategories" :total="totals.expense" @pick="emit('pick-category', $event)" />
      <section class="card recent-card">
        <div class="section-head">
          <h2>最近记录</h2>
          <button type="button" class="btn btn-ghost" @click="emit('view-all')">查看全部</button>
        </div>
        <EmptyState v-if="!recentRecords.length" text="这个期间还没有记录" />
        <ul v-else class="recent-list">
          <li
            v-for="(row, index) in recentRecords"
            :key="`${row.source}-${row.id}-${index}`"
            class="recent-item"
            role="button"
            tabindex="0"
            :aria-label="`${row.counterparty || '未知对方'} ${fmtMoney(row.amount)}，打开详情`"
            @click="emit('open-record', row)"
            @keydown.enter.prevent="emit('open-record', row)"
            @keydown.space.prevent="emit('open-record', row)"
          >
            <div class="recent-main">
              <span class="recent-name">{{ row.counterparty || '未知对方' }}</span>
              <span class="recent-meta">
                <span class="recent-cat">{{ row.isRefund ? '退款' : dirLabel[row.direction] }} · {{ row.category }}</span>
                <span class="recent-time">{{ fmtRecordTime(row) }}</span>
              </span>
            </div>
            <span class="recent-amount" :class="amountTone(row)">{{ amountSign(row) }}{{ fmtMoney(row.amount) }}</span>
          </li>
        </ul>
      </section>
    </template>
    <template v-else>
      <BalanceTrend :rows="balanceSeries" />
      <TrendMonthly :rows="monthly" />
    </template>
  </div>
</template>
