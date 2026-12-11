<script setup>
import { computed } from 'vue';
import StatsCard from '@/components/layout/StatsCard.vue';
import BaseChart from './BaseChart.vue';
import RankTable from '@/components/tables/RankTable.vue';
import { calendarOption, HEAT_COLORS } from '@/utils/chartOptions.js';
import { fmtMoney } from '@/utils/format.js';
import { WEEKDAYS } from '@/lib/stats.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
});

const option = computed(() => calendarOption(props.rows));
const total = computed(() => props.rows.reduce((sum, row) => sum + row.expense, 0));
const maxDay = computed(() => Math.max(0, ...props.rows.map((row) => row.expense)));
// 一个月一行，卡片高度跟着月份数走，避免两个月时格子拉得过大
const height = computed(() => {
  const months = new Set(props.rows.map((row) => row.date.slice(0, 7))).size;
  return `${Math.max(120, months * 36 + 26)}px`;
});

const dayName = (date) => {
  const day = new Date(`${date}T00:00:00`);
  return `${day.getMonth() + 1}月${day.getDate()}日 ${WEEKDAYS[(day.getDay() + 6) % 7]}`;
};

// 表格只列花得最多的 10 天，和热力图里颜色最深的格子对得上
const topDays = computed(() =>
  [...props.rows]
    .sort((a, b) => b.expense - a.expense)
    .slice(0, 10)
    .map((row) => ({
      name: dayName(row.date),
      amount: row.expense,
      count: row.count || 0,
      share: total.value ? row.expense / total.value : 0,
    })),
);

const note = computed(() => {
  if (!props.rows.length) return '';
  const spendDays = props.rows.filter((row) => row.expense > 0).length;
  const avg = total.value / props.rows.length;
  return `一共 ${props.rows.length} 天，其中 ${spendDays} 天有支出，平均每天 ${fmtMoney(avg)}。颜色越深，这一天花得越多。`;
});
</script>

<template>
  <StatsCard title="哪几天花得最狠" hint="一天一格，颜色越深金额越大" :empty="!rows.length">
    <template #table>
      <RankTable name-label="日期" :rows="topDays" :total="total" />
      <p class="stat-note">只列花得最多的 10 天，按金额从多到少排。</p>
    </template>
    <template #chart>
      <BaseChart :option="option" :height="height" />
      <div class="heat-legend" aria-hidden="true">
        <span>少</span>
        <i v-for="color in HEAT_COLORS" :key="color" :style="{ background: color }"></i>
        <span>多</span>
        <em>最深一天 {{ fmtMoney(maxDay) }}</em>
      </div>
      <p class="chart-note">{{ note }}</p>
    </template>
  </StatsCard>
</template>