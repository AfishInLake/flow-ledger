<script setup>
import { fmtMoney } from '../../utils/format.js';

// 银行流水自带联机余额，这里只把 auditBankBalance 的结论翻译成人话。
// 每家银行各算一条余额链：不同卡的余额接不上，混在一起会全是假断点。
const props = defineProps({ audits: { type: Array, default: () => [] } });

// 断点列表为空但 ok 为 false 时，是「逐笔都对得上、首尾总额不一致」，
// 这时候说「有 0 处断点」只会让人困惑，直接报差额。
function summaryOf(audit) {
  if (!audit) return '';
  if (audit.ok) return `余额连续 ${audit.checked}/${audit.checked}`;
  if (audit.breaks.length) return `有 ${audit.breaks.length} 处断点`;
  return `期初 + 流水与期末差 ${fmtMoney(Math.abs(audit.difference || 0))}`;
}
</script>

<template>
  <section class="card">
    <div class="section-head"><h2>银行余额</h2><span class="hint">上一笔余额 + 本笔金额 = 本笔余额</span></div>
    <p v-if="!props.audits.length" class="muted">还没有导入银行卡流水。</p>
    <div v-for="item in props.audits" :key="item.source" class="audit-account">
      <h3 v-if="props.audits.length > 1" class="audit-account-head">{{ item.label }}</h3>
      <template v-if="item.audit && item.audit.checked">
        <div class="audit-summary" :class="item.audit.ok ? 'ok' : 'bad'">{{ summaryOf(item.audit) }}</div>
        <p class="audit-line">期初 {{ fmtMoney(item.audit.startBalance) }} + 流水 {{ fmtMoney(item.audit.netFlow) }} = 期末 {{ fmtMoney(item.audit.endBalance) }}</p>
        <ul v-if="item.audit.breaks.length" class="audit-breaks">
          <li v-for="(item2, index) in item.audit.breaks" :key="index">
            {{ item2.counterparty }}：应有 {{ fmtMoney(item2.expected) }}，实际 {{ fmtMoney(item2.actual) }}
          </li>
        </ul>
      </template>
      <!-- checked 为 0 但仍有期初期末：只有一笔带联机余额，够看余额不够验连续 -->
      <template v-else-if="item.audit && item.audit.start">
        <p class="muted">只有 1 笔余额记录，无法做连续校验；当前余额 {{ fmtMoney(item.audit.endBalance) }}。</p>
        <p class="audit-line">期初 {{ fmtMoney(item.audit.startBalance) }} + 流水 {{ fmtMoney(item.audit.netFlow) }} = 期末 {{ fmtMoney(item.audit.endBalance) }}</p>
      </template>
      <!-- 真的没有联机余额字段，别拿「有 0 处断点」吓人 -->
      <p v-else-if="item.audit" class="muted">{{ item.label }}这份流水没有联机余额字段，余额连续性暂时核对不了。</p>
    </div>
  </section>
</template>