import { computed, reactive } from 'vue';
import { PERIODS, anchorOf, filterByPeriod, filterByRange, periodCaption, rangeOf } from '../lib/period.js';

// 两本账各记各的期间：在钱包里选「近 30 天」不该把银行卡也改成 30 天
export function usePeriod(records, ledger) {
  const slots = reactive({});
  const DEFAULT_SLOT = { period: 'all', start: '', end: '' };

  const keyOf = () => (ledger ? ledger.value : 'all');
  const slot = () => slots[keyOf()] || DEFAULT_SLOT;
  function update(patch) {
    slots[keyOf()] = { ...slot(), ...patch };
  }

  const period = computed({
    get: () => slot().period,
    set: (value) => update({ period: value }),
  });
  const customStart = computed({
    get: () => slot().start,
    set: (value) => update({ start: value }),
  });
  const customEnd = computed({
    get: () => slot().end,
    set: (value) => update({ end: value }),
  });

  // 以最后一笔账单为基准，历史账单也能用「近 30 天」
  const anchor = computed(() => anchorOf(records.value));
  const scoped = computed(() => {
    const current = slot();
    if (current.period === 'custom') return filterByRange(records.value, current.start, current.end);
    return filterByPeriod(records.value, current.period, anchor.value);
  });
  const range = computed(() => rangeOf(scoped.value));
  const caption = computed(() => periodCaption(slot().period, anchor.value));

  function setCustomRange(start, end) {
    customStart.value = start;
    customEnd.value = end;
    period.value = 'custom';
  }

  // 清除本机数据后两本账的期间/自选区间都要归位，否则会停在上一次的区间
  function reset() {
    for (const key of Object.keys(slots)) delete slots[key];
  }

  return {
    period,
    periods: PERIODS,
    anchor,
    customStart,
    customEnd,
    scoped,
    range,
    caption,
    setCustomRange,
    reset,
  };
}