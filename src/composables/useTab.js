import { onBeforeUnmount, onMounted, ref } from 'vue';

// 四个固定入口；旧的 #overview 还留在书签里，映射到首页
const TAB_IDS = ['home', 'records', 'analysis', 'reconcile'];
const LEGACY = { overview: 'home' };

function normalizeTab(id) {
  const mapped = LEGACY[id] || id;
  return TAB_IDS.includes(mapped) ? mapped : 'home';
}

function readTab() {
  const raw = typeof location !== 'undefined' ? location.hash : '';
  return normalizeTab(raw.replace(/^#\/?/, ''));
}

// 标签页记在 URL hash 里：刷新、前进后退都停在原地
export function useTab() {
  const tab = ref(readTab());

  function sync() {
    tab.value = readTab();
  }

  function go(next) {
    if (!TAB_IDS.includes(next) && !LEGACY[next]) return;
    const mapped = normalizeTab(next);
    tab.value = mapped;
    if (typeof location !== 'undefined' && location.hash !== `#${mapped}`) location.hash = mapped;
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  onMounted(() => window.addEventListener('hashchange', sync));
  onBeforeUnmount(() => window.removeEventListener('hashchange', sync));

  return { tab, go };
}