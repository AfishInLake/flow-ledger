<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps({
  categories: { type: Array, default: () => [] },
  sources: { type: Array, default: () => [] },
  tagOptions: { type: Array, default: () => [] },
});
const emit = defineEmits(['reset']);

const keyword = defineModel('keyword', { type: String, default: '' });
const source = defineModel('source', { type: String, default: '' });
const direction = defineModel('direction', { type: String, default: '' });
const category = defineModel('category', { type: String, default: '' });
const tags = defineModel('tags', { type: String, default: '' });
const exclude = defineModel('exclude', { type: String, default: '' });
const refundUnmatched = defineModel('refundUnmatched', { type: Boolean, default: false });
const from = defineModel('from', { type: String, default: '' });
const to = defineModel('to', { type: String, default: '' });
const min = defineModel('min', { type: String, default: '' });
const max = defineModel('max', { type: String, default: '' });

const DIRECTION_OPTIONS = [
  { value: '', label: '全部' },
  { value: 'expense', label: '支出' },
  { value: 'income', label: '收入' },
  { value: 'neutral', label: '不计入收支' },
];
const EXCLUDE_OPTIONS = [
  { value: '', label: '全部' },
  // 注意 stats.js 的口径：exclude=no 是“只看计入”，exclude=yes 是“只看不计入”
  { value: 'no', label: '计入' },
  { value: 'yes', label: '不计入' },
];

const panel = ref('');
const toolbar = ref(null);
const popover = ref(null);
// 模板里的 model ref 会自动解包成值，所以按字段名查 ref 再写，避免把字符串当 ref 用。
const models = { source, direction, category, tags, exclude, from, to, min, max };
const sourceLabel = computed(() => props.sources.find((item) => item.value === source.value)?.label || '');
const directionLabel = computed(() => DIRECTION_OPTIONS.find((item) => item.value === direction.value)?.label || '');
const excludeLabel = computed(() => EXCLUDE_OPTIONS.find((item) => item.value === exclude.value)?.label || '');
const rangeLabel = computed(() => {
  if (from.value && to.value) return `${from.value} ~ ${to.value}`;
  return from.value || to.value || '';
});
const amountLabel = computed(() => {
  if (min.value && max.value) return `¥${min.value} ~ ¥${max.value}`;
  if (min.value) return `≥ ¥${min.value}`;
  if (max.value) return `≤ ¥${max.value}`;
  return '';
});
const hasActive = computed(() =>
  Boolean(
    keyword.value.trim() ||
    source.value ||
    direction.value ||
    category.value ||
    tags.value ||
    exclude.value ||
    refundUnmatched.value ||
    from.value ||
    to.value ||
    min.value ||
    max.value,
  ),
);

// 只开了面板还没选东西时也算「在用筛选」，否则点开浮层看不到入口高亮
function togglePanel(name) {
  panel.value = panel.value === name ? '' : name;
}

function pick(field, value) {
  models[field].value = value;
  panel.value = '';
}

function clearRange() {
  from.value = '';
  to.value = '';
}

function clearAmount() {
  min.value = '';
  max.value = '';
}

function reset() {
  panel.value = '';
  emit('reset');
}

// 浮层关掉的两条路：Esc 和点外面。列表本身不遮挡页面，所以不做遮罩。
function onPointerDown(event) {
  if (!panel.value) return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (toolbar.value?.contains(target) || popover.value?.contains(target)) return;
  panel.value = '';
}

function onKeydown(event) {
  if (event.key !== 'Escape' || !panel.value) return;
  // 弹层（详情面板/设置/标记）自己会处理 Esc，别把两层一起关掉
  if (document.querySelector('.record-sheet, .drawer, .modal')) return;
  event.preventDefault();
  panel.value = '';
}

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown);
  document.addEventListener('keydown', onKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown);
  document.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <div ref="toolbar" class="record-toolbar">
    <label class="search-field">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
        <circle cx="11" cy="11" r="6.4" />
        <path d="m16 16 4 4" stroke-linecap="round" />
      </svg>
      <input v-model="keyword" type="search" placeholder="搜对方、商品、标签或备注" aria-label="搜索记录" />
    </label>
    <div class="filter-chips">
      <button type="button" class="chip" data-filter="source" :class="{ active: source || panel === 'source' }" @click="togglePanel('source')">
        {{ sourceLabel || '来源' }}
      </button>
      <button type="button" class="chip" data-filter="direction" :class="{ active: direction || panel === 'direction' }" @click="togglePanel('direction')">
        {{ direction ? directionLabel : '收支' }}
      </button>
      <button type="button" class="chip" data-filter="category" :class="{ active: category || panel === 'category' }" @click="togglePanel('category')">
        {{ category || '分类' }}
      </button>
      <button type="button" class="chip" data-filter="tags" :class="{ active: tags || panel === 'tags' }" @click="togglePanel('tags')">
        {{ tags || '标签' }}
      </button>
      <button type="button" class="chip" data-filter="exclude" :class="{ active: exclude || panel === 'exclude' }" @click="togglePanel('exclude')">
        {{ exclude ? excludeLabel : '计入状态' }}
      </button>
      <button type="button" class="chip" data-filter="range" :class="{ active: rangeLabel || panel === 'range' }" @click="togglePanel('range')">
        {{ rangeLabel || '日期' }}
      </button>
      <button type="button" class="chip" data-filter="amount" :class="{ active: amountLabel || panel === 'amount' }" @click="togglePanel('amount')">
        {{ amountLabel || '金额' }}
      </button>
      <button type="button" class="chip" data-filter="refund" :class="{ active: refundUnmatched }" @click="refundUnmatched = !refundUnmatched">
        退款未配对
      </button>
      <button v-if="hasActive" type="button" class="chip chip-reset" data-filter="reset" @click="reset">重置</button>
    </div>
  </div>

  <div v-if="panel" ref="popover" class="filter-popover">
    <div v-if="panel === 'source'" class="filter-group">
      <span class="filter-group-label">来源</span>
      <button type="button" class="chip" :class="{ active: !source }" @click="pick('source', '')">全部</button>
      <button
        v-for="item in sources"
        :key="item.value"
        type="button"
        class="chip"
        :class="{ active: source === item.value }"
        @click="pick('source', item.value)"
      >{{ item.label }}</button>
    </div>

    <div v-else-if="panel === 'direction'" class="filter-group">
      <span class="filter-group-label">收支</span>
      <button
        v-for="item in DIRECTION_OPTIONS"
        :key="item.label"
        type="button"
        class="chip"
        :class="{ active: direction === item.value }"
        @click="pick('direction', item.value)"
      >{{ item.label }}</button>
    </div>

    <div v-else-if="panel === 'category'" class="filter-group">
      <span class="filter-group-label">分类</span>
      <button type="button" class="chip" :class="{ active: !category }" @click="pick('category', '')">全部</button>
      <button
        v-for="name in categories"
        :key="name"
        type="button"
        class="chip"
        :class="{ active: category === name }"
        @click="pick('category', name)"
      >{{ name }}</button>
    </div>

    <div v-else-if="panel === 'tags'" class="filter-group">
      <span class="filter-group-label">标签</span>
      <button type="button" class="chip" :class="{ active: !tags }" @click="pick('tags', '')">全部</button>
      <button
        v-for="tag in tagOptions"
        :key="tag"
        type="button"
        class="chip"
        :class="{ active: tags === tag }"
        @click="pick('tags', tag)"
      >{{ tag }}</button>
      <span v-if="!tagOptions.length" class="filter-empty">还没有打标签</span>
    </div>

    <div v-else-if="panel === 'exclude'" class="filter-group">
      <span class="filter-group-label">计入状态</span>
      <button
        v-for="item in EXCLUDE_OPTIONS"
        :key="item.label"
        type="button"
        class="chip"
        :class="{ active: exclude === item.value }"
        @click="pick('exclude', item.value)"
      >{{ item.label }}</button>
    </div>

    <div v-else-if="panel === 'range'" class="filter-group">
      <span class="filter-group-label">日期</span>
      <label class="filter-inline">
        <span>开始</span>
        <input v-model="from" type="date" />
      </label>
      <label class="filter-inline">
        <span>结束</span>
        <input v-model="to" type="date" />
      </label>
      <button type="button" class="chip" @click="clearRange">清除日期</button>
    </div>

    <div v-else-if="panel === 'amount'" class="filter-group">
      <span class="filter-group-label">金额</span>
      <label class="filter-inline">
        <span>最低</span>
        <input v-model="min" type="number" inputmode="decimal" placeholder="不限" />
      </label>
      <label class="filter-inline">
        <span>最高</span>
        <input v-model="max" type="number" inputmode="decimal" placeholder="不限" />
      </label>
      <button type="button" class="chip" @click="clearAmount">清除金额</button>
    </div>

    <div class="filter-popover-actions">
      <button type="button" class="btn btn-ghost" @click="panel = ''">完成</button>
    </div>
  </div>
</template>