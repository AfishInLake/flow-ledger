<script setup>
import { computed } from 'vue';

const props = defineProps({
  ledger: { type: String, default: 'wallet' },
  options: { type: Array, default: () => [] },
});

// 两本账互不去重，得说清楚各自回答什么问题，否则看到重复金额会以为是 bug
const text = computed(() => {
  if (props.options.length < 2) return '';
  return props.ledger === 'bank'
    ? '这本账统计的是这张卡的全部进出：微信/支付宝用这张卡代付的消费、转账、还信用卡都在里面，所以「支出」不等于真实消费，看余额和结余的变化更准。'
    : '这本账统计的是微信/支付宝里的全部进出：充值、提现、转账都算，结余就是零钱 + 余额的净变化；不和银行卡流水去重，银行卡的结余在「银行卡」账本里单独算。';
});
</script>

<template>
  <div v-if="text" class="reconcile ledger-note">
    <div>{{ text }}</div>
  </div>
</template>