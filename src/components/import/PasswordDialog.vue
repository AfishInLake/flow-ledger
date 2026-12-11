<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { useDialogA11y } from '../../composables/useDialogA11y.js';

// 加密 PDF（如中国银行流水）没有口令时弹出来要口令；口令只在内存里用，不落存档
const props = defineProps({
  open: { type: Boolean, default: false },
  fileName: { type: String, default: '' },
  error: { type: String, default: '' },
  busy: { type: Boolean, default: false },
});
const emit = defineEmits(['submit', 'cancel']);

const panel = ref(null);
const input = ref(null);
const password = ref('');

useDialogA11y(
  () => props.open,
  panel,
  () => emit('cancel'),
);

watch(
  () => props.open,
  async (open) => {
    if (!open) return;
    password.value = '';
    await nextTick();
    input.value?.focus();
  },
);

const canSubmit = computed(() => password.value.trim().length > 0 && !props.busy);

function submit() {
  if (!canSubmit.value) return;
  emit('submit', password.value.trim());
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="open" class="modal-layer">
        <div class="modal-backdrop" @click="emit('cancel')"></div>
        <div ref="panel" class="modal" tabindex="-1" role="dialog" aria-modal="true" aria-label="输入 PDF 口令">
          <header class="modal-head">
            <div>
              <h2>这个 PDF 需要打开口令</h2>
              <p class="modal-sub" :title="fileName">{{ fileName }}</p>
            </div>
            <button type="button" class="btn btn-icon" aria-label="关闭" @click="emit('cancel')">×</button>
          </header>

          <div class="modal-body">
            <label class="field">
              <span>打开口令</span>
              <input
                ref="input"
                v-model="password"
                type="password"
                autocomplete="off"
                placeholder="银行导出时设置的口令"
                @keydown.enter.prevent="submit"
              />
            </label>
            <p class="field-hint">口令只用于本次导入，不会保存到本机，也不会写进页面。</p>
            <p v-if="error" class="mark-count is-empty">{{ error }}</p>
          </div>

          <footer class="modal-foot">
            <button type="button" class="btn btn-ghost" @click="emit('cancel')">跳过这个文件</button>
            <span class="modal-spacer"></span>
            <button type="button" class="btn btn-primary" :disabled="!canSubmit" @click="submit">
              {{ busy ? '正在打开…' : '继续导入' }}
            </button>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>