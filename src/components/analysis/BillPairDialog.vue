<script setup>
import { computed, ref, watch } from 'vue';
import { manualPairOf, recordKeyOf } from '../../lib/pairs.js';
import { sourceText } from '../../lib/sources.js';
import { fmtDate, fmtMoney } from '../../utils/format.js';
import { useDialogA11y } from '../../composables/useDialogA11y.js';

const props = defineProps({
  open: { type: Boolean, default: false },
  records: { type: Array, default: () => [] },
});
const emit = defineEmits(['close', 'pair']);

const panel = ref(null);
const expenseKeyword = ref('');
const incomeKeyword = ref('');
const expensePick = ref(null);
const incomePick = ref(null);
// 一年几千笔的账单，列表一次最多渲染这么多；搜索不受限制
const LIMIT = 60;

useDialogA11y(
  () => props.open,
  panel,
  () => emit('close'),
);

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    expenseKeyword.value = '';
    incomeKeyword.value = '';
    expensePick.value = null;
    incomePick.value = null;
  },
);

const pickedKey = (rec) => (rec ? recordKeyOf(rec) : '');
const matchText = (rec, keyword) => {
  const text = keyword.trim().toLowerCase();
  if (!text) return true;
  return `${rec.counterparty || ''} ${sourceText(rec.source)} ${rec.category || ''} ${rec.amount}`
    .toLowerCase()
    .includes(text);
};

const optionsOf = (direction, keyword) =>
  props.records
    .filter((rec) => rec.direction === direction && rec.amount > 0 && matchText(rec, keyword))
    .sort((a, b) => b.time - a.time)
    .slice(0, LIMIT);

const expenseOptions = computed(() => optionsOf('expense', expenseKeyword.value));
const incomeOptions = computed(() => optionsOf('income', incomeKeyword.value));

const preview = computed(() =>
  expensePick.value && incomePick.value ? manualPairOf(expensePick.value, incomePick.value) : null,
);
const diff = computed(() =>
  expensePick.value && incomePick.value ? Math.round(Math.abs(expensePick.value.amount - incomePick.value.amount) * 100) / 100 : 0,
);

function toggle(side, rec) {
  if (side === 'expense') expensePick.value = pickedKey(expensePick.value) === recordKeyOf(rec) ? null : rec;
  else incomePick.value = pickedKey(incomePick.value) === recordKeyOf(rec) ? null : rec;
}

const isPicked = (side, rec) =>
  side === 'expense' ? pickedKey(expensePick.value) === recordKeyOf(rec) : pickedKey(incomePick.value) === recordKeyOf(rec);

function submit() {
  if (!preview.value) return;
  emit('pair', { first: expensePick.value, second: incomePick.value });
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="open" class="modal-layer">
        <div class="modal-backdrop" @click="emit('close')"></div>
        <div ref="panel" class="modal pair-dialog" tabindex="-1" role="dialog" aria-modal="true" aria-label="手动配对">
          <header class="modal-head">
            <div>
              <h2>手动配对</h2>
              <p class="modal-sub">选一笔支出和一笔收入，配成同一笔钱来回</p>
            </div>
            <button type="button" class="btn btn-icon" aria-label="关闭" @click="emit('close')">×</button>
          </header>

          <div class="modal-body pair-pick">
            <section class="pair-pick-col">
              <h3>支出</h3>
              <input v-model="expenseKeyword" type="search" placeholder="搜索对方、来源或分类" aria-label="搜索支出记录" />
              <ul class="pair-pick-list">
                <li v-for="rec in expenseOptions" :key="`out-${recordKeyOf(rec)}`">
                  <button type="button" class="pair-pick-row" :class="{ active: isPicked('expense', rec) }" @click="toggle('expense', rec)">
                    <span class="pair-pick-date">{{ fmtDate(rec.time).slice(5) }}</span>
                    <span class="pair-pick-name" :title="rec.counterparty">{{ rec.counterparty || rec.category || '未知对方' }}</span>
                    <span class="pair-pick-amount">-{{ fmtMoney(rec.amount) }}</span>
                  </button>
                </li>
              </ul>
              <p v-if="!expenseOptions.length" class="pair-pick-empty">没有匹配的支出记录</p>
            </section>

            <section class="pair-pick-col">
              <h3>收入</h3>
              <input v-model="incomeKeyword" type="search" placeholder="搜索对方、来源或分类" aria-label="搜索收入记录" />
              <ul class="pair-pick-list">
                <li v-for="rec in incomeOptions" :key="`in-${recordKeyOf(rec)}`">
                  <button type="button" class="pair-pick-row" :class="{ active: isPicked('income', rec) }" @click="toggle('income', rec)">
                    <span class="pair-pick-date">{{ fmtDate(rec.time).slice(5) }}</span>
                    <span class="pair-pick-name" :title="rec.counterparty">{{ rec.counterparty || rec.category || '未知对方' }}</span>
                    <span class="pair-pick-amount">+{{ fmtMoney(rec.amount) }}</span>
                  </button>
                </li>
              </ul>
              <p v-if="!incomeOptions.length" class="pair-pick-empty">没有匹配的收入记录</p>
            </section>
          </div>

          <div class="pair-pick-summary" :class="{ 'is-empty': !preview }">
            <template v-if="preview">
              <p>
                <span>{{ fmtDate(preview.out.time).slice(5) }} {{ preview.out.counterparty || '支出' }} {{ fmtMoney(preview.out.amount) }}</span>
                <span class="pair-summary-arrow">↔</span>
                <span>{{ fmtDate(preview.in.time).slice(5) }} {{ preview.in.counterparty || '收入' }} {{ fmtMoney(preview.in.amount) }}</span>
              </p>
              <p class="pair-summary-note">
                {{ preview.kind === 'refund' ? '收入是退款：按退款冲减原支出' : '按卡间互转抵消：两边都不算支出和收入' }}<template v-if="diff > 0">，两笔差 {{ fmtMoney(diff) }}</template>
              </p>
            </template>
            <template v-else>左边选一笔支出、右边选一笔收入</template>
          </div>

          <footer class="modal-foot">
            <span class="modal-spacer"></span>
            <button type="button" class="btn" @click="emit('close')">取消</button>
            <button type="button" class="btn btn-primary" :disabled="!preview" @click="submit">确认配对</button>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>