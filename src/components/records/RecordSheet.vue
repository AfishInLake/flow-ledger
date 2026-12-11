<script setup>
import { computed, ref, watch } from 'vue';
import TagPicker from './TagPicker.vue';
import CategoryPicker from './CategoryPicker.vue';
import { useDialogA11y } from '../../composables/useDialogA11y.js';
import { ruleImpact } from '../../lib/categoryRules.js';
import { tagEffects } from '../../lib/tags.js';
import { fmtRecordTime, fmtMoney } from '../../utils/format.js';
import { sourceText } from '../../lib/sources.js';

const props = defineProps({
  open: { type: Boolean, default: false },
  record: { type: Object, default: null },
  records: { type: Array, default: () => [] },
  // 影响评估只看当前账本+当前期间的记录，和明细页看到的范围一致
  impactRecords: { type: Array, default: () => [] },
  rules: { type: Array, default: () => [] },
  hasOverride: { type: Boolean, default: false },
  overlapPair: { type: Object, default: null },
  // 'wallet' 表示这笔来自钱包账本，另一本是银行卡；'bank' 反过来，文案别指向自己
  overlapSide: { type: String, default: 'wallet' },
  subcategories: { type: Object, default: () => ({}) },
});
const emit = defineEmits(['close', 'save', 'remove']);

const exclude = ref(false);
const category = ref('其他');
const subcategory = ref('');
const tags = ref([]);
const note = ref('');
const applyToMerchant = ref(false);
const panel = ref(null);

const refundOriginal = computed(() => {
  if (!props.record?.isRefund || !props.record.refundOfId) return null;
  return props.records.find(
    (item) => item.source === props.record.source && item.id === props.record.refundOfId,
  ) || null;
});

const impact = computed(() => {
  if (!applyToMerchant.value || !props.record?.counterparty) return { count: 0, neutralToCounted: 0 };
  const rows = props.impactRecords.length ? props.impactRecords : props.records;
  return ruleImpact(rows, {
    keyword: props.record.counterparty,
    category: category.value,
    subcategory: subcategory.value,
    tags: tags.value,
  });
});

// 对账说明永远指向「另一本账」那笔：从银行卡侧点进来时说的是钱包那笔，不是它自己。
const overlapOtherLedger = computed(() => (props.overlapSide === 'bank' ? '钱包' : '银行卡'));
const overlapOther = computed(() => {
  if (!props.overlapPair) return null;
  return props.overlapSide === 'bank' ? props.overlapPair.wallet : props.overlapPair.bank;
});

// 被关闭/已退款的原始交易不是退款行：它自己就是原支出，别按“未配对退款”解释。
const refundedTotal = computed(() => Number(props.record?.refundedAmount) || 0);
const netExpense = computed(() => {
  const rec = props.record;
  if (!rec) return 0;
  return Number(rec.netAmount ?? Math.max(0, rec.amount - refundedTotal.value)) || 0;
});
// 已经关闭或全额退回的支出在统计里就是 0：不再给「计入」和分类，避免改了也没用。
const settled = computed(() => {
  const rec = props.record;
  if (!rec || rec.isRefund) return false;
  // 有退款入账时只有全额冲平才算「不用再管」；部分退款（净额 > 0）保留编辑
  if (refundedTotal.value > 0) return netExpense.value <= 0.005;
  // 交易关闭 / 已退款但没有退款入账：本来就是 0
  return Boolean(rec.voided);
});
const statusNote = computed(() => {
  const rec = props.record;
  if (!rec) return '';
  if (refundedTotal.value <= 0) return `这笔的状态是「${rec.status || '已关闭'}」，统计时不计入支出。`;
  return netExpense.value > 0
    ? `已退回 ${fmtMoney(refundedTotal.value)}，统计时按净额 ${fmtMoney(netExpense.value)} 计入支出。`
    : `已退回 ${fmtMoney(refundedTotal.value)}，统计时不计入支出。`;
});

watch(
  () => [props.open, props.record],
  ([open]) => {
    if (!open || !props.record) return;
    exclude.value = Boolean(props.record.excludedFromSpend);
    category.value = props.record.category || '其他';
    subcategory.value = props.record.subcategory || '';
    tags.value = [...(props.record.tags || [])];
    note.value = props.record.note || '';
    applyToMerchant.value = false;
  },
  { immediate: true },
);

function onTagChange(next) {
  tags.value = next;
  // 工资/房租/给家人/报销的连带效果集中写在 lib/tags.js，方便单测
  const effect = tagEffects(next, { category: category.value, direction: props.record?.direction || '' });
  if (!effect) return;
  if (effect.category) {
    category.value = effect.category;
    subcategory.value = '';
  }
  if (typeof effect.excluded === 'boolean') exclude.value = effect.excluded;
}

function save() {
  emit('save', {
    exclude: exclude.value,
    category: category.value,
    subcategory: subcategory.value,
    tags: tags.value,
    note: note.value.trim(),
    applyToMerchant: applyToMerchant.value && Boolean(props.record?.counterparty),
  });
}

function onKeydown(event) {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') save();
}

// Esc / Tab 循环 / 滚动锁 / 焦点归还是共用的，Cmd+Enter 保存留在这里
useDialogA11y(
  () => props.open,
  panel,
  () => emit('close'),
);
</script>

<template>
  <Teleport to="body">
    <Transition name="sheet">
      <div v-if="open && record" class="record-sheet-layer" @keydown="onKeydown">
        <div class="record-sheet-backdrop" @click="emit('close')"></div>
        <section ref="panel" class="record-sheet" tabindex="-1" role="dialog" aria-modal="true" aria-label="记录详情">
          <header class="sheet-head">
            <div>
              <strong class="sheet-amount" :class="record.direction === 'income' ? 'tone-income' : 'tone-expense'">{{ fmtMoney(record.amount) }}</strong>
              <p class="sheet-merchant">{{ record.counterparty || '未知对方' }}</p>
              <p class="sheet-meta">{{ fmtRecordTime(record) }} · {{ sourceText(record.source) }} · {{ record.method || '—' }}</p>
            </div>
            <button type="button" class="btn btn-icon" aria-label="关闭" @click="emit('close')">×</button>
          </header>

          <div class="sheet-body">
            <label v-if="!record.isRefund && !settled" class="switch-row">
              <span><b>计入个人支出</b><small>关闭后不计入生活消费，但保留在流水里</small></span>
              <input
                class="switch"
                type="checkbox"
                :checked="!exclude"
                @change="exclude = !$event.target.checked"
              />
            </label>

            <section v-if="!record.isRefund && !settled" class="sheet-block">
              <h3>分类</h3>
              <CategoryPicker
                v-model="category"
                v-model:subcategory="subcategory"
                v-model:apply-to-merchant="applyToMerchant"
                :subcategories="subcategories"
                :counterparty="record.counterparty"
                :impact="impact"
              />
            </section>

            <section class="sheet-block">
              <h3>标签</h3>
              <TagPicker :model-value="tags" @update:model-value="onTagChange" />
            </section>

            <section class="sheet-block">
              <h3>备注</h3>
              <textarea v-model="note" maxlength="200" rows="3" placeholder="比如：客户现场打车，已报销"></textarea>
            </section>

            <section v-if="record.isRefund || record.voided || settled" class="sheet-block">
              <h3>{{ record.isRefund ? '退款' : '交易状态' }}</h3>
              <template v-if="record.isRefund">
                <p v-if="refundOriginal" class="sheet-note">已冲减原支出 {{ fmtMoney(refundOriginal.amount) }}（{{ fmtRecordTime(refundOriginal) }}，{{ refundOriginal.counterparty }}）</p>
                <p v-else class="sheet-note warn">未找到原支出，已作为未配对退款统计。</p>
              </template>
              <p v-else class="sheet-note">{{ statusNote }}</p>
            </section>

            <section v-if="overlapPair" class="sheet-block">
              <h3>对账</h3>
              <p class="sheet-note">{{ overlapOtherLedger }} {{ fmtMoney(overlapOther.amount) }}（{{ fmtRecordTime(overlapOther) }}，{{ overlapOther.counterparty || '未知对方' }}）与这笔相差 {{ overlapPair.days }} 天。</p>
            </section>
          </div>

          <footer class="sheet-foot">
            <button v-if="hasOverride" type="button" class="btn btn-ghost" @click="emit('remove')">清除本笔记覆盖</button>
            <span class="sheet-spacer"></span>
            <button type="button" class="btn" @click="emit('close')">取消</button>
            <button type="button" class="btn btn-primary" @click="save">保存</button>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>
