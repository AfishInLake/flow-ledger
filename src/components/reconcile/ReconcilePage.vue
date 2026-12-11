<script setup>
import OverlapPanel from './OverlapPanel.vue';
import BalanceAuditPanel from './BalanceAuditPanel.vue';
import { fmtMoney } from '../../utils/format.js';

// overlap / audits 都是全量的，不随着上方期间和账本切换变化，所以页面上直接说明这一点。
defineProps({
  overlap: { type: Object, default: null },
  audits: { type: Array, default: () => [] },
  refunds: { type: Object, default: () => ({}) },
  hasWallet: { type: Boolean, default: false },
  hasBank: { type: Boolean, default: false },
});
const emit = defineEmits(['open-record']);
</script>

<template>
  <div class="reconcile-page">
    <p class="reconcile-scope">下面是全部已导入账单，不随时间范围和账本切换变化。</p>
    <section class="card">
      <div class="section-head"><h2>退款配对</h2></div>
      <p class="reconcile-line">退款 {{ fmtMoney(refunds.refund) }} · 已配对 {{ fmtMoney(refunds.refundMatched) }} · 未配对 {{ fmtMoney(refunds.refundUnmatched) }}</p>
    </section>
    <OverlapPanel
      v-if="hasWallet && hasBank && overlap"
      :pairs="overlap.pairs"
      :matched-amount="overlap.matchedAmount"
      :matched-count="overlap.matchedCount"
      @open="emit('open-record', $event)"
    />
    <BalanceAuditPanel v-if="hasBank" :audits="audits" />
    <section v-if="!hasWallet || !hasBank" class="card empty-reconcile">
      <p v-if="!hasWallet">还没有导入钱包账单（微信 / 支付宝）。</p>
      <p v-if="!hasBank">还没有导入银行卡流水。</p>
      <p>导入钱包账单和银行卡流水后，这里会显示重叠与余额对账。</p>
    </section>
  </div>
</template>
