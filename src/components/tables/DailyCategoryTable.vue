<script setup>
import { computed } from 'vue';
import { fmtMoney, fmtMoneyShort } from '../../utils/format.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
  categories: { type: Array, default: () => [] },
  limit: { type: Number, default: 30 },
});

// 表格固定看最近 30 天，新的在上；图表在手机上会缩到 14 天
const recent = computed(() => props.rows.slice(-props.limit).reverse());

// 列：前 5 个分类 + 其余合并，避免表格太宽
const columns = computed(() => {
  const named = props.categories.filter((name) => name !== '其他');
  const top = named.slice(0, 5);
  const rest = [...named.slice(5), '其他'];
  return { top, rest };
});

const rows = computed(() =>
  recent.value.map((row) => {
    const cells = columns.value.top.map((name) => row.parts[name] || 0);
    const restAmount = columns.value.rest.reduce((sum, name) => sum + (row.parts[name] || 0), 0);
    return { date: row.date, cells, rest: restAmount, total: row.total };
  }),
);

const sums = computed(() => {
  const total = rows.value.reduce((sum, row) => sum + row.total, 0);
  const cells = columns.value.top.map((_, index) => rows.value.reduce((sum, row) => sum + row.cells[index], 0));
  const rest = rows.value.reduce((sum, row) => sum + row.rest, 0);
  return { total, cells, rest };
});

const hasRest = computed(() => sums.value.rest > 0);
</script>

<template>
  <div class="stat-body scroll">
    <table class="stat-table wide">
      <thead>
        <tr>
          <th>日期</th>
          <th v-for="name in columns.top" :key="name" class="num" :title="name">{{ name }}</th>
          <th v-if="hasRest" class="num">其余</th>
          <th class="num">当天合计</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.date" class="stat-row">
          <td><div class="stat-name"><span class="stat-label">{{ row.date.slice(5) }}</span></div></td>
          <td v-for="(value, index) in row.cells" :key="index" class="num" :title="fmtMoney(value)">
            {{ value ? fmtMoneyShort(value) : '—' }}
          </td>
          <td v-if="hasRest" class="num">{{ row.rest ? fmtMoneyShort(row.rest) : '—' }}</td>
          <td class="num stat-amount">{{ fmtMoneyShort(row.total) }}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <td>合计 {{ rows.length }} 天</td>
          <td v-for="(value, index) in sums.cells" :key="index" class="num">
            {{ value ? fmtMoneyShort(value) : '—' }}
          </td>
          <td v-if="hasRest" class="num">{{ fmtMoneyShort(sums.rest) }}</td>
          <td class="num">{{ fmtMoneyShort(sums.total) }}</td>
        </tr>
      </tfoot>
    </table>
  </div>
  <p class="stat-note">最近 {{ rows.length }} 天，新的在上；点图表里的柱子也能看当天明细。</p>
</template>