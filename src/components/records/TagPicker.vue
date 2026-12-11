<script setup>
import { ref } from 'vue';
import { TAG_PRESETS } from '../../lib/tags.js';
const props = defineProps({ modelValue: { type: Array, default: () => [] } });
const emit = defineEmits(['update:modelValue']);
const custom = ref('');

function toggle(tag) {
  const next = props.modelValue.includes(tag)
    ? props.modelValue.filter((item) => item !== tag)
    : [...props.modelValue, tag];
  emit('update:modelValue', next);
}
function addCustom() {
  const tag = custom.value.trim().slice(0, 12);
  if (!tag || props.modelValue.includes(tag) || props.modelValue.length >= 8) return;
  emit('update:modelValue', [...props.modelValue, tag]);
  custom.value = '';
}
</script>

<template>
  <div class="tag-picker">
    <button
      v-for="tag in TAG_PRESETS"
      :key="tag"
      type="button"
      class="chip"
      :class="{ active: modelValue.includes(tag) }"
      @click="toggle(tag)"
    >{{ tag }}</button>
    <button
      v-for="tag in modelValue.filter((item) => !TAG_PRESETS.includes(item))"
      :key="tag"
      type="button"
      class="chip active"
      @click="toggle(tag)"
    >{{ tag }} ×</button>
    <input v-model="custom" class="tag-input" maxlength="12" placeholder="自定义标签" @keydown.enter.prevent="addCustom" />
  </div>
</template>
