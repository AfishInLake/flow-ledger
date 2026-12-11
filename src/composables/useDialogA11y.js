import { nextTick, onBeforeUnmount, watch } from 'vue';

// 弹层（详情面板 / 设置抽屉 / 标记弹窗）共用的可访问性：
// 打开时锁住页面滚动、把焦点移进面板；Tab 在面板内循环，Esc 关闭；
// 关闭后把焦点还给当初打开它的按钮，键盘用户不会迷路。
const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

// 同时开两个弹层时只有最上面那层响应 Esc；滚动锁按层计数，避免提前解锁
const stack = [];
let lockCount = 0;
let savedOverflow = '';

function lockScroll() {
  if (lockCount === 0) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  lockCount += 1;
}

function unlockScroll() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) document.body.style.overflow = savedOverflow;
}

function focusables(root) {
  if (!root) return [];
  return [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
}

export function useDialogA11y(open, panel, onClose) {
  const layer = { handleKeydown: null };
  let restoreTo = null;
  let active = false;

  function handleKeydown(event) {
    if (stack[stack.length - 1] !== layer) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const root = panel.value;
    if (!root) return;
    const items = focusables(root);
    if (!items.length) {
      event.preventDefault();
      root.focus({ preventScroll: true });
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const current = document.activeElement;
    if (!root.contains(current)) {
      event.preventDefault();
      first.focus();
      return;
    }
    if (event.shiftKey && (current === first || current === root)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  }
  layer.handleKeydown = handleKeydown;

  function release() {
    if (!active) return;
    active = false;
    document.removeEventListener('keydown', handleKeydown, true);
    const index = stack.indexOf(layer);
    if (index >= 0) stack.splice(index, 1);
    unlockScroll();
    const target = restoreTo;
    restoreTo = null;
    if (target && typeof target.focus === 'function' && document.contains(target)) {
      target.focus({ preventScroll: true });
    }
  }

  watch(
    open,
    async (value) => {
      if (value) {
        if (active) return;
        active = true;
        restoreTo = document.activeElement;
        lockScroll();
        stack.push(layer);
        document.addEventListener('keydown', handleKeydown, true);
        await nextTick();
        panel.value?.focus?.({ preventScroll: true });
      } else {
        release();
      }
    },
    { immediate: true },
  );

  onBeforeUnmount(release);
}