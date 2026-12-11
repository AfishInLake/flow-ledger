import { onBeforeUnmount, onMounted, ref } from 'vue';

export function useMedia(query) {
  // 首帧就按真实媒体查询取值，否则手机上会先渲染一帧桌面表格再切换
  const initial =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : false;
  const matches = ref(initial);
  let mql = null;
  const update = () => {
    matches.value = mql ? mql.matches : false;
  };

  onMounted(() => {
    mql = window.matchMedia(query);
    update();
    mql.addEventListener('change', update);
  });

  onBeforeUnmount(() => mql?.removeEventListener('change', update));

  return matches;
}