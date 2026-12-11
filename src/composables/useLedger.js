import { computed, ref, watch } from 'vue';
import { SOURCE_TEXT, ledgerOf, sourceText } from '../lib/sources.js';

const KEY = 'flow-ledger:ledger';

// sources 只是兜底文案：真正显示时按账本里实际导入的来源生成，顺序跟 SOURCE_TEXT 一致
const LEDGERS = [
  { value: 'wallet', label: '钱包', sources: '微信 · 支付宝' },
  { value: 'bank', label: '银行卡', sources: '招商银行 · 建设银行 · 中国银行' },
];

const SOURCE_ORDER = Object.keys(SOURCE_TEXT);

function sourcesText(present) {
  return SOURCE_ORDER.filter((source) => present.has(source))
    .map(sourceText)
    .join(' · ');
}

function readSaved() {
  try {
    return localStorage.getItem(KEY) === 'bank' ? 'bank' : 'wallet';
  } catch {
    return 'wallet';
  }
}

// 两本账：钱包（微信/支付宝）看消费方向，银行卡看收支结余，分头计算、互不去重
export function useLedger(records) {
  const ledger = ref(readSaved());

  const options = computed(() => {
    const counts = { wallet: 0, bank: 0 };
    const present = { wallet: new Set(), bank: new Set() };
    for (const rec of records.value) {
      const key = ledgerOf(rec);
      counts[key]++;
      if (rec.source) present[key].add(rec.source);
    }
    return LEDGERS.map((item) => ({
      ...item,
      sources: sourcesText(present[item.value]) || item.sources,
      count: counts[item.value],
    })).filter((item) => item.count > 0);
  });

  // 只导入了银行流水时，别让用户停在空的钱包账本上
  watch(
    options,
    (list) => {
      if (!list.length) return;
      if (!list.some((item) => item.value === ledger.value)) ledger.value = list[0].value;
    },
    { immediate: true },
  );

  watch(ledger, (value) => {
    try {
      localStorage.setItem(KEY, value);
    } catch {
      /* 隐私模式下不记忆 */
    }
  });

  const ledgerRecords = computed(() => records.value.filter((rec) => ledgerOf(rec) === ledger.value));

  return { ledger, options, ledgerRecords };
}