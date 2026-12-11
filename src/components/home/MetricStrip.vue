<script setup>
defineProps({ items: { type: Array, default: () => [] } });
</script>

<template>
  <div class="metric-strip">
    <div v-for="item in items" :key="item.label" class="metric-card">
      <span class="metric-label">{{ item.label }}</span>
      <strong class="metric-value" :class="[item.tone, item.range ? 'is-range' : '']">
        <template v-if="item.range && item.parts">
          <!-- 两个金额之间留一个真实空格：既是视觉间隔，也是唯一允许折行的位置 -->
          <span class="range-part">{{ item.parts[0] }}</span> <span class="range-part">→&nbsp;{{ item.parts[1] }}</span>
        </template>
        <template v-else>{{ item.value }}</template>
      </strong>
      <small class="metric-sub">{{ item.sub }}</small>
    </div>
  </div>
</template>
