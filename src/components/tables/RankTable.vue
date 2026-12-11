<script setup>
import { computed } from 'vue';
import ShareCell from './ShareCell.vue';
import { fmtMoney } from '../../utils/format.js';

const props = defineProps({
  nameLabel: { type: String, default: '名称' },
  rows: { type: Array, default: () => [] },
  pickable: { type: Boolean, default: false },
  showAvg: { type: Boolean, default: false },
  ranked: { type: Boolean, default: true },
  topName: { type: String, default: '' },
  // 全部支出的总额：排行榜可能只展示前 N 名，合计行的占比要按它算
  total: { type: Number, default: 0 },
  // 行尾的小操作，比如「标记」，不传就不显示
  actionLabel: { type: String, default: '' },
});

const emit = defineEmits(['pick', 'action']);

const sums = computed(() =>
  props.rows.reduce(
    (acc, row) => ({ amount: acc.amount + row.amount, count: acc.count + row.count }),
    { amount: 0, count: 0 },
  ),
);
const avgTotal = computed(() => (sums.value.count ? sums.value.amount / sums.value.count : 0));
const totalShare = computed(() => {
  if (!props.total) return '100%';
  return `${((sums.value.amount / props.total) * 100).toFixed(1)}%`;
});
const top = computed(() => props.topName || (props.ranked && props.rows.length ? props.rows[0].name : ''));

function avgOf(row) {
  if (row.avg != null) return row.avg;
  return row.count ? row.amount / row.count : 0;
}
</script>

<template>
  <div class="stat-body">
    <table class="stat-table">
      <thead>
        <tr>
          <th>{{ nameLabel }}</th>
          <th class="num">花了多少</th>
          <th class="share-col" title="占全部支出的比例">占比</th>
          <th class="num col-count">笔数</th>
          <th v-if="showAvg" class="num col-avg">平均每笔</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(row, index) in rows"
          :key="row.name"
          class="stat-row"
          :class="{ pickable, top: row.name === top }"
          @click="pickable && emit('pick', row.name)"
        >
          <td>
            <div class="stat-name">
              <span v-if="ranked" class="stat-rank">{{ index + 1 }}</span>
              <span class="stat-label" :title="row.name">{{ row.name }}</span>
              <span v-if="row.name === top" class="stat-badge">最花钱</span>
              <button v-if="actionLabel" type="button" class="stat-action" @click.stop="emit('action', row)">
                {{ actionLabel }}
              </button>
            </div>
          </td>
          <td class="num stat-amount">{{ fmtMoney(row.amount) }}</td>
          <td class="share-col"><ShareCell :value="row.share" tone="expense" /></td>
          <td class="num col-count">{{ row.count }}</td>
          <td v-if="showAvg" class="num col-avg">{{ fmtMoney(avgOf(row)) }}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <td>合计 {{ rows.length }} 项</td>
          <td class="num">{{ fmtMoney(sums.amount) }}</td>
          <td class="share-col">{{ totalShare }}</td>
          <td class="num col-count">{{ sums.count }}</td>
          <td v-if="showAvg" class="num col-avg">{{ fmtMoney(avgTotal) }}</td>
        </tr>
      </tfoot>
    </table>
    <p v-if="pickable" class="stat-note">点任意一行，可以跳到明细查看这一类的每一笔。</p>
  </div>
</template>