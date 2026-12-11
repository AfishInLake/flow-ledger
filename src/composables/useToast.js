import { ref } from 'vue';

const toasts = ref([]);
let seq = 0;

// 轻提示：保存成功、清除完成这类，别用弹窗打断
export function useToast() {
  function toast(text, tone = 'info') {
    const id = ++seq;
    toasts.value = [...toasts.value, { id, text, tone }];
    setTimeout(() => {
      toasts.value = toasts.value.filter((item) => item.id !== id);
    }, 2600);
  }

  return { toasts, toast };
}