import { computed, ref } from 'vue';

// 转账口径按账本分开记：默认两本账都「全部计入」，收入/支出/结余和账单里所有进出对得上；
// 也可以按账本改成不算收支，只看消费。
export const SCOPE_KEY = 'flow-ledger:scope';
export const DEFAULT_TRANSFERS = { wallet: 'all', bank: 'all' };

export const TRANSFER_MODES = [
  { value: 'none', label: '全部不计收支' },
  { value: 'expense', label: '转出计入支出' },
  { value: 'income', label: '仅计入收入' },
  { value: 'all', label: '全部计入' },
];

function readSaved() {
  try {
    const raw = JSON.parse(localStorage.getItem(SCOPE_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

export function useScope(ledger) {
  const saved = readSaved();
  const byLedger = ref({
    wallet: saved.wallet || DEFAULT_TRANSFERS.wallet,
    bank: saved.bank || DEFAULT_TRANSFERS.bank,
  });
  const current = computed(() => (ledger?.value === 'bank' ? 'bank' : 'wallet'));
  const transfers = computed({
    get: () => byLedger.value[current.value],
    set: (value) => {
      byLedger.value = { ...byLedger.value, [current.value]: value };
      try {
        localStorage.setItem(SCOPE_KEY, JSON.stringify(byLedger.value));
      } catch {
        // 隐私模式下存不了就只在本次会话里生效
      }
    },
  });
  const refundsOffset = ref(true);
  const scope = computed(() => ({ transfers: transfers.value, refundsOffset: refundsOffset.value }));
  return { transfers, refundsOffset, scope };
}