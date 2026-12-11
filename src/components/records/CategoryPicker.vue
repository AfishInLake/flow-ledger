<script setup>
import { computed } from 'vue';
import { CATEGORIES } from '../../lib/rules.js';
import { GROUP_BY_NAME } from '../../lib/taxonomy.js';

const props = defineProps({
  modelValue: { type: String, default: '其他' },
  subcategory: { type: String, default: '' },
  subcategories: { type: Object, default: () => ({}) },
  counterparty: { type: String, default: '' },
  applyToMerchant: { type: Boolean, default: false },
  impact: { type: Object, default: () => ({ count: 0, neutralToCounted: 0 }) },
});
const emit = defineEmits(['update:modelValue', 'update:subcategory', 'update:applyToMerchant']);

const OPTIONS = CATEGORIES.filter((name) => name !== '退款');
const groupId = computed(() => GROUP_BY_NAME.get(props.modelValue)?.id || '');
const subOptions = computed(() => props.subcategories[groupId.value] || []);

function pickGroup(name) {
  emit('update:modelValue', name);
  emit('update:subcategory', '');
}
</script>

<template>
  <div class="category-picker">
    <span class="picker-label">大类</span>
    <button
      v-for="name in OPTIONS"
      :key="name"
      type="button"
      class="chip"
      :class="{ active: modelValue === name }"
      @click="pickGroup(name)"
    >{{ name }}</button>

    <template v-if="subOptions.length">
      <span class="picker-label">小类</span>
      <button type="button" class="chip" :class="{ active: !subcategory }" @click="emit('update:subcategory', '')">未细分</button>
      <button
        v-for="name in subOptions"
        :key="name"
        type="button"
        class="chip"
        :class="{ active: subcategory === name }"
        @click="emit('update:subcategory', name)"
      >{{ name }}</button>
    </template>

    <label v-if="counterparty" class="check-row">
      <input type="checkbox" :checked="applyToMerchant" @change="emit('update:applyToMerchant', $event.target.checked)" />
      应用到同商户（{{ counterparty }}）
    </label>
    <p v-if="applyToMerchant && impact.neutralToCounted > 0" class="impact-warning">
      其中 {{ impact.neutralToCounted }} 笔原本不计收支，会被计入支出。
    </p>
  </div>
</template>