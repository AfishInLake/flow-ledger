<script setup>
import { fmtRecordTime, fmtMoney } from '../../utils/format.js';
import { sourceText } from '../../lib/sources.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
  sortKey: { type: String, default: 'time' },
  sortDir: { type: String, default: 'desc' },
  selectedKey: { type: String, default: '' },
});
const emit = defineEmits(['sort', 'mark', 'open']);

const columns = [
  { key: 'time', label: '时间', sortable: true },
  { key: 'source', label: '来源' },
  { key: 'direction', label: '收支' },
  { key: 'amount', label: '金额', sortable: true },
  { key: 'category', label: '分类' },
  { key: 'tags', label: '标签' },
  { key: 'counterparty', label: '交易对方' },
  { key: 'item', label: '商品说明' },
  { key: 'method', label: '支付方式' },
  { key: 'actions', label: '' },
];

const dirLabel = { expense: '支出', income: '收入', neutral: '不计入收支' };
const rowKey = (row) => `${row.source}:${row.id}`;
</script>

<template>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th
            v-for="col in columns"
            :key="col.key"
            :class="{ sortable: col.sortable }"
            @click="col.sortable && emit('sort', col.key)"
          >
            {{ col.label }}<template v-if="col.sortable && sortKey === col.key">{{ sortDir === 'desc' ? ' ↓' : ' ↑' }}</template>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(row, index) in props.rows"
          :key="`${row.source}-${row.id}-${index}`"
          class="row-openable"
          tabindex="0"
          :aria-label="`${row.counterparty || '未知对方'} ${fmtMoney(row.amount)}，查看详情`"
          :class="{ 'is-selected': selectedKey && rowKey(row) === selectedKey }"
          @click="emit('open', row)"
          @keydown.enter.prevent="emit('open', row)"
        >
          <td class="nowrap">{{ fmtRecordTime(row) }}</td>
          <td class="nowrap">{{ sourceText(row.source) }}</td>
          <td>
            <span class="tag" :class="row.isRefund ? 'neutral' : row.direction">
              {{ row.isRefund ? '退款' : dirLabel[row.direction] }}
            </span>
            <span v-if="row.excludedFromSpend" class="badge-excluded">不计入</span>
          </td>
          <td class="num" :class="row.direction === 'income' ? 'tone-income' : row.direction === 'expense' ? 'tone-expense' : ''">
            {{ fmtMoney(row.amount) }}
          </td>
          <td class="nowrap">
            <button
              type="button"
              class="cat-mark"
              :class="{ 'is-manual': row.categoryRule }"
              :title="row.categoryRule ? '手动标记的分类，点击修改' : '点击给这个对方标记分类'"
              @click.stop="emit('mark', row)"
            >{{ row.category }}</button>
          </td>
          <td class="table-tags">{{ (row.tags || []).join(' / ') }}</td>
          <td>{{ row.counterparty }}</td>
          <td>{{ row.item }}</td>
          <td class="nowrap">{{ row.method }}</td>
          <td class="row-actions">
            <button type="button" class="row-more" aria-label="查看详情" title="查看详情" @click.stop="emit('open', row)">⋯</button>
          </td>
        </tr>
        <tr v-if="!props.rows.length">
          <td colspan="10" class="empty">没有符合条件的记录</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>