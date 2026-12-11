<script setup>
import { ref, watch } from 'vue';
import { PERIODS } from '../../lib/period.js';
import ViewToggle from './ViewToggle.vue';

const props = defineProps({
  modelValue: { type: String, default: 'all' },
  view: { type: String, default: 'table' },
  showView: { type: Boolean, default: true },
  customStart: { type: String, default: '' },
  customEnd: { type: String, default: '' },
  months: { type: Array, default: () => [] },
  minDate: { type: String, default: '' },
  maxDate: { type: String, default: '' },
});
const emit = defineEmits(['update:modelValue', 'update:view', 'apply-range']);

// 面板里的草稿值：改完点「看这段时间」才生效
const draftStart = ref('');
const draftEnd = ref('');

watch(
  () => [props.modelValue, props.customStart, props.customEnd],
  () => {
    if (props.modelValue !== 'custom') return;
    if (props.customStart) draftStart.value = props.customStart;
    if (props.customEnd) draftEnd.value = props.customEnd;
    if (!draftStart.value) draftStart.value = props.minDate;
    if (!draftEnd.value) draftEnd.value = props.maxDate;
  },
  { immediate: true },
);

function pickMonth(month) {
  draftStart.value = month.start;
  draftEnd.value = month.end;
  emit('apply-range', { start: month.start, end: month.end });
}

function applyRange() {
  let start = draftStart.value;
  let end = draftEnd.value;
  if (!start || !end) return;
  if (start > end) [start, end] = [end, start];
  draftStart.value = start;
  draftEnd.value = end;
  emit('apply-range', { start, end });
}
</script>

<template>
  <div class="period-bar">
    <div class="segmented" role="group" aria-label="时间范围">
      <button
        v-for="item in PERIODS"
        :key="item.value"
        type="button"
        class="seg"
        :class="{ active: modelValue === item.value }"
        @click="emit('update:modelValue', item.value)"
      >
        {{ item.label }}
      </button>
    </div>
    <ViewToggle
      v-if="showView"
      :model-value="view"
      @update:model-value="emit('update:view', $event)"
    />

    <div v-if="modelValue === 'custom'" class="range-panel">
      <div v-if="months.length" class="range-row">
        <span class="range-label">按月看</span>
        <div class="month-chips">
          <button
            v-for="month in months"
            :key="month.value"
            type="button"
            class="month-chip"
            :class="{ active: month.start === customStart && month.end === customEnd }"
            :title="month.title"
            @click="pickMonth(month)"
          >
            {{ month.label }}
          </button>
        </div>
      </div>
      <div class="range-row">
        <span class="range-label">自己选</span>
        <input
          v-model="draftStart"
          class="range-input"
          type="date"
          :min="minDate"
          :max="maxDate"
          aria-label="开始日期"
        />
        <span class="range-label">到</span>
        <input
          v-model="draftEnd"
          class="range-input"
          type="date"
          :min="minDate"
          :max="maxDate"
          aria-label="结束日期"
        />
        <button type="button" class="btn btn-primary range-apply" @click="applyRange">
          看这段时间
        </button>
      </div>
      <p class="range-tip">直接点月份最快；日期含首尾两天，账单以外的日子不会凭空多出记录。</p>
    </div>
  </div>
</template>
