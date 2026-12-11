<script setup>
import { ref } from 'vue';

const props = defineProps({
  busy: { type: Boolean, default: false },
  progress: { type: String, default: '' },
  compact: { type: Boolean, default: false },
});
const emit = defineEmits(['files']);

const inputEl = ref(null);
const over = ref(false);

function pick() {
  inputEl.value?.click();
}

function onChange(event) {
  const files = event.target.files;
  if (files && files.length) emit('files', files);
  event.target.value = '';
}

function onDrop(event) {
  over.value = false;
  const files = event.dataTransfer?.files;
  if (files && files.length) emit('files', files);
}
</script>

<template>
  <div
    class="dropzone"
    :class="{ over, compact: props.compact, busy: props.busy }"
    role="button"
    tabindex="0"
    @click="pick"
    @keydown.enter.prevent="pick"
    @keydown.space.prevent="pick"
    @dragover.prevent="over = true"
    @dragleave.prevent="over = false"
    @drop.prevent="onDrop"
  >
    <input ref="inputEl" class="sr-only" type="file" accept=".xlsx,.xls,.csv,.pdf,.zip" multiple @change="onChange" />
    <span class="dropzone-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6">
        <path d="M12 16V4m0 0 4.2 4.2M12 4 7.8 8.2" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" stroke-linecap="round" />
      </svg>
    </span>
    <p class="dropzone-title">{{ compact ? '继续添加账单' : '把账单文件拖进来' }}</p>
    <p class="dropzone-sub">
      或者 <span class="link">从电脑里选文件</span>
    </p>
    <p class="dropzone-meta">微信 .xlsx / .csv · 支付宝 .csv · 招商银行 / 建设银行 / 中国银行流水 .pdf / .xls / .zip · 可以一次选多个</p>
    <p v-if="busy" class="dropzone-progress">{{ progress || '正在解析…' }}</p>
  </div>
</template>