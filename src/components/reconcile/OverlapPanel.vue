<script setup>
import { computed, ref } from 'vue';
import { fmtMoney } from '../../utils/format.js';

// 只做证据级粗配：列出同额、日期相近的钱包/银行记录，忽略只影响这份列表，不动统计。
const props = defineProps({
  pairs: { type: Array, default: () => [] },
  matchedAmount: { type: Number, default: 0 },
  matchedCount: { type: Number, default: 0 },
});
const emit = defineEmits(['open']);

// 同一笔银行记录可能配到多笔钱包记录，只用 bank.id 做键会撞车、忽略一串。
const pairKey = (pair) => `${pair.bank.id}:${pair.wallet.id}`;

const ignored = ref(new Set());
const visible = computed(() => props.pairs.filter((pair) => !ignored.value.has(pairKey(pair))));

function ignore(pair) {
  ignored.value = new Set([...ignored.value, pairKey(pair)]);
}
</script>

<template>
  <section class="card">
    <div class="section-head"><h2>与银行卡重叠</h2><span class="hint">{{ matchedCount }} 笔 · {{ fmtMoney(matchedAmount) }} 可粗配</span></div>
    <p v-if="!pairs.length" class="muted">没有可配对的同额记录。</p>
    <ul v-else-if="visible.length" class="overlap-list">
      <li v-for="pair in visible" :key="pairKey(pair)" class="overlap-item">
        <button type="button" class="overlap-main" @click="emit('open', pair.wallet)">
          <span>{{ pair.wallet.counterparty }}</span>
          <strong>{{ fmtMoney(pair.wallet.amount) }}</strong>
        </button>
        <div class="overlap-meta">
          银行 {{ pair.bank.counterparty }} · 相差 {{ pair.days }} 天
        </div>
        <button type="button" class="btn btn-ghost" @click="ignore(pair)">忽略</button>
      </li>
    </ul>
    <p v-else class="muted">已全部忽略，汇总数字不变。</p>
  </section>
</template>