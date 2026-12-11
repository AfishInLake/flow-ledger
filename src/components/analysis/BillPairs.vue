<script setup>
import { computed, ref } from 'vue';
import ChartCard from '../charts/ChartCard.vue';
import BillPairDialog from './BillPairDialog.vue';
import { detectTransferPairs, refundPairsOf, recordKeyOf, statusOf, pairKeyOf, splitPairKey } from '../../lib/pairs.js';
import { sourceText } from '../../lib/sources.js';
import { fmtDate, fmtMoney } from '../../utils/format.js';

const props = defineProps({
  records: { type: Array, default: () => [] },
  state: { type: Object, default: () => ({ v: 1, items: {} }) },
});
const emit = defineEmits(['confirm', 'ignore', 'restore', 'manual', 'reset']);

const dialogOpen = ref(false);
const expanded = ref(false);
const PREVIEW = 6;

const md = (date) => (date instanceof Date ? fmtDate(date).slice(5) : '');

const byKey = computed(() => new Map(props.records.map((rec) => [recordKeyOf(rec), rec])));

// 退款对来自 linkRefunds 的结果；被解除的对自动配对已经跳过，
// 从状态里把两条记录找回来，清单上仍然看得见、还能撤销。
const refundRows = computed(() => {
  const rows = refundPairsOf(props.records).map((row) => ({
    ...row,
    status: statusOf(props.state, row.outKey, row.inKey) || 'auto',
  }));
  const seen = new Set(rows.map((row) => pairKeyOf(row.outKey, row.inKey)));
  for (const [key, item] of Object.entries(props.state?.items || {})) {
    if (item.status !== 'ignored' || item.kind !== 'refund' || seen.has(key)) continue;
    const parts = splitPairKey(key);
    if (!parts) continue;
    const [outKey, inKey] = parts;
    const out = byKey.value.get(outKey);
    const within = byKey.value.get(inKey);
    if (!out || !within) continue;
    rows.push({
      kind: 'refund',
      outKey,
      inKey,
      out,
      in: within,
      amount: out.amount,
      refundAmount: within.amount,
      days: Math.max(0, Math.round((within.time - out.time) / 86400000)),
      source: out.source || '',
      name: out.counterparty || '',
      status: 'ignored',
    });
  }
  return rows.sort((a, b) => a.out.time - b.out.time);
});

const transferRows = computed(() =>
  detectTransferPairs(props.records)
    .map((row) => ({ ...row, status: statusOf(props.state, row.outKey, row.inKey) || 'suggested' }))
    .sort((a, b) => Number(b.status === 'suggested') - Number(a.status === 'suggested') || a.out.time - b.out.time),
);

const pendingCount = computed(
  () => refundRows.value.filter((row) => row.status === 'suggested').length +
    transferRows.value.filter((row) => row.status === 'suggested').length,
);
const doneCount = computed(
  () => refundRows.value.filter((row) => row.status === 'auto' || row.status === 'confirmed').length +
    transferRows.value.filter((row) => row.status === 'confirmed').length,
);
const ignoredCount = computed(
  () => refundRows.value.filter((row) => row.status === 'ignored').length +
    transferRows.value.filter((row) => row.status === 'ignored').length,
);

// 清单一长就收着，先给前几对；「全部」按钮摊开
const refundVisible = computed(() => (expanded.value ? refundRows.value : refundRows.value.slice(0, PREVIEW)));
const transferVisible = computed(() => (expanded.value ? transferRows.value : transferRows.value.slice(0, PREVIEW)));
const hiddenCount = computed(() => refundRows.value.length + transferRows.value.length -
  refundVisible.value.length - transferVisible.value.length);

const REFUND_STATE = {
  auto: { tone: 'is-done', text: '已自动冲减' },
  confirmed: { tone: 'is-done', text: '已确认冲减' },
  ignored: { tone: 'is-off', text: '已解除' },
  suggested: { tone: 'is-pending', text: '待确认' },
};
const TRANSFER_STATE = {
  suggested: { tone: 'is-pending', text: '待确认' },
  confirmed: { tone: 'is-done', text: '已抵消' },
  ignored: { tone: 'is-off', text: '已忽略' },
};

const refundState = (status) => REFUND_STATE[status] || REFUND_STATE.suggested;
const transferState = (status) => TRANSFER_STATE[status] || TRANSFER_STATE.suggested;

// 退款永远已经冲减（自动或手动），「解除」把原单还原成全额
const refundNote = (row) => {
  const rest = Math.max(0, row.amount - row.refundAmount);
  return `${md(row.out.time)} 支出 ${fmtMoney(row.amount)} · ${md(row.in.time)} 退款 ${fmtMoney(row.refundAmount)}${
    row.days ? `（隔 ${row.days} 天）` : ''
  } · 净 ${fmtMoney(rest)}`;
};

const transferNote = (row) =>
  `${sourceText(row.outSource)} → ${sourceText(row.inSource)} · ${md(row.out.time)} → ${md(row.in.time)}${
    row.days ? `（隔 ${row.days} 天）` : '（当天到账）'
  }${row.diff > 0 ? ` · 差额 ${fmtMoney(row.diff)}` : ''}`;

function setStatus(status, row) {
  if (status) emit(status, row);
  else emit('restore', row);
}
</script>

<template>
  <ChartCard title="账单配对" hint="同一笔钱来回不算两次支出：退款自动冲减原单，卡间互转确认后才从预测里剔除">
    <div class="pair-head">
      <p class="pair-summary">
        <template v-if="refundRows.length || transferRows.length">
          待确认 <b>{{ pendingCount }}</b> 对 · 已抵消 <b>{{ doneCount }}</b> 对<template v-if="ignoredCount"> · 已忽略 <b>{{ ignoredCount }}</b> 对</template>
        </template>
        <template v-else>没有发现需要配对的记录</template>
      </p>
      <span class="pair-head-actions">
        <button v-if="hiddenCount > 0 || expanded" type="button" class="btn btn-ghost" @click="expanded = !expanded">
          {{ expanded ? '收起' : `展开全部（还有 ${hiddenCount} 对）` }}
        </button>
        <button type="button" class="btn" @click="dialogOpen = true">手动配对</button>
      </span>
    </div>

    <section v-if="refundRows.length" class="pair-group">
      <h4 class="pair-group-title">退款冲减 <small>买完又退的钱，冲减原支出；解除后原单恢复全额</small></h4>
      <ul class="pair-list">
        <li v-for="row in refundVisible" :key="`refund-${pairKeyOf(row.outKey, row.inKey)}`" class="pair-item" :class="refundState(row.status).tone">
          <div class="pair-main">
            <p class="pair-title">
              <span class="pair-name">{{ row.name || '未知对方' }}</span>
              <span class="pair-badge">{{ refundState(row.status).text }}</span>
            </p>
            <p class="pair-note">{{ refundNote(row) }}</p>
          </div>
          <div class="pair-amount">
            <strong>{{ fmtMoney(row.amount) }}</strong>
            <small v-if="row.refundAmount < row.amount">退 {{ fmtMoney(row.refundAmount) }}</small>
            <small v-else>全额退回</small>
          </div>
          <div class="pair-actions">
            <button v-if="row.status === 'ignored'" type="button" class="btn btn-ghost" @click="setStatus(null, row)">撤销解除</button>
            <button v-else type="button" class="btn btn-ghost" @click="setStatus('ignore', row)">解除这对</button>
          </div>
        </li>
      </ul>
    </section>

    <section v-if="transferRows.length" class="pair-group">
      <h4 class="pair-group-title">卡间互转 <small>一张卡转出、另一张卡转入，确认后两边都不算支出和收入</small></h4>
      <ul class="pair-list">
        <li v-for="row in transferVisible" :key="`transfer-${pairKeyOf(row.outKey, row.inKey)}`" class="pair-item" :class="transferState(row.status).tone">
          <div class="pair-main">
            <p class="pair-title">
              <span class="pair-name">{{ row.name || '本人转账' }}</span>
              <span class="pair-badge">{{ transferState(row.status).text }}</span>
            </p>
            <p class="pair-note">{{ transferNote(row) }}</p>
          </div>
          <div class="pair-amount">
            <strong>{{ fmtMoney(row.amount) }}</strong>
            <small>转入 {{ fmtMoney(row.inAmount) }}</small>
          </div>
          <div class="pair-actions">
            <template v-if="row.status === 'suggested'">
              <button type="button" class="btn btn-primary" @click="setStatus('confirm', row)">确认抵消</button>
              <button type="button" class="btn btn-ghost" @click="setStatus('ignore', row)">不是</button>
            </template>
            <button v-else-if="row.status === 'confirmed'" type="button" class="btn btn-ghost" @click="setStatus('ignore', row)">解除</button>
            <button v-else type="button" class="btn btn-ghost" @click="setStatus(null, row)">恢复</button>
          </div>
        </li>
      </ul>
    </section>

    <p class="chart-note">
      只认「资金流转」类的两个方向：同一对方、隔 0~3 天到账、金额只少不多（差额在 100 元或 5% 以内）。消费、工资、房租不会进候选池，宁可不配也不瞎配。
      配对只影响预测和统计的口径（避免同一笔钱算两次），不会改动流水明细和余额对账；状态存在本机，重新导入账单后仍然有效。
      <button v-if="refundRows.length || transferRows.length" type="button" class="link pair-reset" @click="emit('reset')">重置全部配对</button>
    </p>

    <BillPairDialog
      :open="dialogOpen"
      :records="records"
      @close="dialogOpen = false"
      @pair="(payload) => { dialogOpen = false; emit('manual', payload); }"
    />
  </ChartCard>
</template>