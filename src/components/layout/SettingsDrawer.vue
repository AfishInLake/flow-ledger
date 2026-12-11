<script setup>
import { computed, reactive, ref, watch } from 'vue';
import FileChip from '@/components/import/FileChip.vue';
import { useDialogA11y } from '@/composables/useDialogA11y.js';
import { PUBLIC_GROUPS } from '@/lib/taxonomy.js';

const props = defineProps({
  open: { type: Boolean, default: false },
  groups: { type: Array, default: () => [] },
  transfers: { type: String, default: 'none' },
  refundsOffset: { type: Boolean, default: true },
  savedAt: { type: String, default: '' },
  storageState: { type: String, default: 'idle' },
  categoryRules: { type: Array, default: () => [] },
  // 当前账本 + 期间里出现过的标签：{ name, count }
  tags: { type: Array, default: () => [] },
  taxonomy: { type: Object, default: () => ({ subcategories: {}, buckets: { rent: 'housing', family: 'social' } }) },
});
const emit = defineEmits([
  'close',
  'update:transfers',
  'update:refundsOffset',
  'remove-group',
  'remove-rule',
  'remove-tag',
  'add-l2',
  'remove-l2',
  'rename-l2',
  'set-bucket',
  'clear-all',
]);

const transferModes = [
  { value: 'none', label: '不算收支', hint: '充值、提现只是过路钱，只看消费，结余会和账单进出对不上' },
  { value: 'expense', label: '转出算支出', hint: '转出去的钱当花掉，转入不算收入' },
  { value: 'income', label: '只算收入', hint: '别人转给你的算收入，转出去的不算支出' },
  { value: 'all', label: '都算（默认）', hint: '转入算收入、转出算支出，结余和账单里所有进出对得上' },
];

const panel = ref(null);
const confirming = ref(false);
let confirmTimer = null;
const drafts = reactive({});
const subcategories = computed(() => props.taxonomy?.subcategories || {});
const buckets = computed(() => props.taxonomy?.buckets || { rent: 'housing', family: 'social' });

function addDraft(groupId) {
  const value = String(drafts[groupId] || '').trim();
  if (!value) return;
  emit('add-l2', { groupId, name: value });
  drafts[groupId] = '';
}

function renameL2(groupId, from, event) {
  const to = String(event.target.value || '').trim();
  if (!to || to === from) {
    event.target.value = from;
    return;
  }
  emit('rename-l2', { groupId, from, to });
}

useDialogA11y(
  () => props.open,
  panel,
  () => emit('close'),
);

watch(
  () => props.open,
  (open) => {
    if (!open) resetConfirm();
  },
);

function resetConfirm() {
  confirming.value = false;
  clearTimeout(confirmTimer);
}

function askClear() {
  if (!confirming.value) {
    confirming.value = true;
    confirmTimer = setTimeout(resetConfirm, 4000);
    return;
  }
  resetConfirm();
  emit('clear-all');
}

const savedText = computed(() => {
  if (props.storageState === 'blocked') return '浏览器不允许本页保存数据，关闭页面后需要重新导入。';
  if (props.storageState === 'saved') {
    if (!props.savedAt) return '已自动保存在这台设备上，下次打开直接接着看。';
    const when = new Date(props.savedAt);
    const pad = (n) => String(n).padStart(2, '0');
    return `上次保存 ${pad(when.getMonth() + 1)}-${pad(when.getDate())} ${pad(when.getHours())}:${pad(when.getMinutes())}，下次打开接着看。`;
  }
  return '导入账单后会自动保存在这台设备上。';
});

// 顶栏在 720–1023 收成一条，保存状态没地方显示，统一放进设置里
const savedState = computed(() => {
  if (props.storageState === 'blocked') return { label: '未保存', tone: 'warn' };
  if (props.storageState === 'saved') return { label: '已保存', tone: 'ok' };
  return { label: '未保存', tone: 'idle' };
});
</script>

<template>
  <Teleport to="body">
    <Transition name="drawer">
      <div v-if="open" class="drawer-layer">
        <div class="drawer-backdrop" @click="emit('close')"></div>
        <aside ref="panel" class="drawer" tabindex="-1" role="dialog" aria-modal="true" aria-label="设置">
          <header class="drawer-head">
            <div>
              <h2>设置</h2>
              <p class="drawer-sub">统计口径、标记和本机数据</p>
            </div>
            <button type="button" class="btn btn-icon" aria-label="关闭" @click="emit('close')">×</button>
          </header>

          <div class="drawer-body">
            <section class="set-block">
              <h3>保存状态</h3>
              <p class="save-state">
                <span class="pill" :class="savedState.tone">{{ savedState.label }}</span>
                <span class="save-text">{{ savedText }}</span>
              </p>
            </section>

            <section class="set-block">
              <h3>转账和红包怎么算</h3>
              <div class="radio-list">
                <label v-for="mode in transferModes" :key="mode.value" class="radio-item">
                  <input
                    type="radio"
                    name="transfers"
                    :value="mode.value"
                    :checked="transfers === mode.value"
                    @change="emit('update:transfers', mode.value)"
                  />
                  <span class="radio-body">
                    <b>{{ mode.label }}</b>
                    <small>{{ mode.hint }}</small>
                  </span>
                </label>
              </div>
            </section>

            <section class="set-block">
              <label class="switch-row">
                <span class="switch-body">
                  <b>退款不计入支出</b>
                  <small>打开后，退款和已关闭的订单不会算进你的花费</small>
                </span>
                <input
                  type="checkbox"
                  class="switch"
                  :checked="refundsOffset"
                  @change="emit('update:refundsOffset', $event.target.checked)"
                />
              </label>
            </section>

            <section class="set-block">
              <h3>分类标记</h3>
              <ul v-if="categoryRules.length" class="rule-list">
                <li v-for="rule in categoryRules" :key="rule.id" class="rule-item">
                  <span class="rule-keyword" :title="rule.keyword">{{ rule.keyword }}</span>
                  <span class="rule-category">{{ rule.category }}<template v-if="rule.subcategory"> / {{ rule.subcategory }}</template><template v-if="rule.tags && rule.tags.length"> · {{ rule.tags.join('、') }}</template></span>
                  <span class="rule-count">{{ rule.count }} 笔</span>
                  <button type="button" class="link" @click="emit('remove-rule', rule.id)">删除</button>
                </li>
              </ul>
              <p v-else class="muted">
                还没有标记。在明细或「花钱最多的对方」里点「标记」，可以把官方标成「其他」的收款方改成正确分类。
              </p>
              <p v-if="categoryRules.length" class="muted">清除本机数据会一起清掉这些标记。</p>
            </section>

            <section class="set-block">
              <h3>分类小类</h3>
              <p class="muted">12 个公共大类固定；小类按你的习惯配置，详情里可以直接选。</p>
              <details v-for="group in PUBLIC_GROUPS" :key="group.id" class="taxonomy-group">
                <summary>
                  <span>{{ group.name }}</span>
                  <small>{{ (subcategories[group.id] || []).length }} 个小类</small>
                </summary>
                <div class="taxonomy-sub-list">
                  <label v-for="sub in subcategories[group.id] || []" :key="sub" class="taxonomy-sub">
                    <input :value="sub" maxlength="12" @change="renameL2(group.id, sub, $event)" />
                    <button type="button" class="link" @click="emit('remove-l2', { groupId: group.id, name: sub })">删除</button>
                  </label>
                  <div class="taxonomy-add">
                    <input v-model="drafts[group.id]" maxlength="12" :placeholder="`在「${group.name}」下加小类`" @keydown.enter.prevent="addDraft(group.id)" />
                    <button type="button" class="btn btn-ghost" @click="addDraft(group.id)">添加</button>
                  </div>
                </div>
              </details>
              <div class="bucket-map">
                <label>
                  <span>房租桶对应</span>
                  <select :value="buckets.rent" @change="emit('set-bucket', { name: 'rent', groupId: $event.target.value })">
                    <option v-for="group in PUBLIC_GROUPS" :key="group.id" :value="group.id">{{ group.name }}</option>
                  </select>
                </label>
                <label>
                  <span>给家人桶对应</span>
                  <select :value="buckets.family" @change="emit('set-bucket', { name: 'family', groupId: $event.target.value })">
                    <option v-for="group in PUBLIC_GROUPS" :key="group.id" :value="group.id">{{ group.name }}</option>
                  </select>
                </label>
              </div>
            </section>

            <section class="set-block">
              <h3>标签</h3>
              <ul v-if="tags.length" class="rule-list">
                <li v-for="tag in tags" :key="tag.name" class="rule-item">
                  <span class="rule-keyword" :title="tag.name">{{ tag.name }}</span>
                  <span class="rule-count">{{ tag.count }} 笔</span>
                  <button type="button" class="link" @click="emit('remove-tag', tag.name)">删除</button>
                </li>
              </ul>
              <p v-else class="muted">在明细里给记录打标签后，会在这里汇总。</p>
            </section>

            <section class="set-block">
              <h3>已导入的账单</h3>
              <div v-if="groups.length" class="chips">
                <FileChip
                  v-for="(group, index) in groups"
                  :key="group.fileName + index"
                  :group="group"
                  removable
                  @remove="emit('remove-group', index)"
                />
              </div>
              <p v-else class="muted">还没有导入账单。</p>
            </section>

            <section class="set-block">
              <h3>本机数据</h3>
              <button type="button" class="btn btn-danger" @click="askClear">
                {{ confirming ? '再点一次确认清除' : '清除本机数据' }}
              </button>
              <p class="muted">清除后，导入的账单、本机存档、分类标记和标签都会被清掉。</p>
            </section>

            <section class="set-block about">
              <h3>关于</h3>
              <p>流水账本 · 离线版 2.5</p>
              <p class="muted">
                微信支付账单（.xlsx / .csv）、支付宝交易明细（.csv）、招商银行 / 建设银行 / 中国银行交易流水（.pdf / .xls / .zip），自动识别格式，重复导入会自动合并。银行流水和微信/支付宝账单会有重叠，建议二选一。官方分类不准时，可以给收款方打「分类标记」。
              </p>
            </section>
          </div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>