<script setup>
import LedgerSwitch from './LedgerSwitch.vue';
import NavIcon from './NavIcon.vue';

defineProps({
  tab: { type: String, default: 'home' },
  ledger: { type: String, default: 'wallet' },
  ledgerOptions: { type: Array, default: () => [] },
  hasData: { type: Boolean, default: false },
  storageState: { type: String, default: 'idle' },
  counts: { type: Object, default: () => ({}) },
});
const emit = defineEmits(['update:tab', 'update:ledger', 'add', 'settings']);

const NAV = [
  { value: 'home', label: '首页', icon: 'home' },
  { value: 'records', label: '明细', icon: 'records' },
  { value: 'analysis', label: '分析', icon: 'analysis' },
  { value: 'reconcile', label: '对账', icon: 'reconcile' },
];
</script>

<template>
  <div class="app-shell">
    <aside class="side-nav">
      <div class="side-brand"><span class="brand-mark" aria-hidden="true">账</span><strong>流水账本</strong></div>
      <nav class="nav-list" aria-label="主导航">
        <button
          v-for="item in NAV"
          :key="item.value"
          type="button"
          class="nav-item"
          :class="{ active: tab === item.value }"
          :data-tab="item.value"
          :aria-current="tab === item.value ? 'page' : undefined"
          :disabled="!hasData && item.value !== 'home'"
          @click="emit('update:tab', item.value)"
        >
          <NavIcon :name="item.icon" /><span>{{ item.label }}</span>
          <span v-if="item.value === 'records' && counts.records" class="nav-count">{{ counts.records }}</span>
        </button>
      </nav>
      <p class="side-status"><i class="dot" aria-hidden="true"></i>{{ storageState === 'blocked' ? '未保存' : '数据只在本机' }}</p>
    </aside>

    <div class="app-body">
      <header class="app-top">
        <div class="top-left">
          <!-- 只有一个账本时没有可切换的东西，不显示切换器 -->
          <LedgerSwitch
            v-if="ledgerOptions.length > 1"
            :model-value="ledger"
            :options="ledgerOptions"
            @update:model-value="emit('update:ledger', $event)"
          />
        </div>
        <div class="top-tools"><slot name="tools" /></div>
        <div class="top-actions">
          <button v-if="hasData" type="button" class="btn btn-primary" @click="emit('add')">添加账单</button>
          <button type="button" class="btn btn-icon" aria-label="设置" @click="emit('settings')">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
              <circle cx="12" cy="12" r="3.2" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.65 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09A1.7 1.7 0 0 0 19.4 15Z" />
            </svg>
          </button>
        </div>
      </header>
      <main class="app-main"><slot /></main>
      <!-- 页脚在 main 之外：读屏和「跳到正文」都把正文和版权分开 -->
      <div class="app-foot"><slot name="footer" /></div>
    </div>

    <nav class="bottom-nav" aria-label="底部导航">
      <button
        v-for="item in NAV"
        :key="item.value"
        type="button"
        class="bottom-item"
        :class="{ active: tab === item.value }"
        :data-tab="item.value"
        :aria-current="tab === item.value ? 'page' : undefined"
        :disabled="!hasData && item.value !== 'home'"
        @click="emit('update:tab', item.value)"
      >
        <NavIcon :name="item.icon" /><span>{{ item.label }}</span>
      </button>
    </nav>
  </div>
</template>