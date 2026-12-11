<script setup>
import { computed, ref, watch } from 'vue';
import { CATEGORIES } from '../../lib/rules.js';
const CATEGORY_OPTIONS = CATEGORIES.filter((name) => name !== '退款');
import { countRuleMatches, matchCategoryRule } from '../../lib/categoryRules.js';
import { useDialogA11y } from '../../composables/useDialogA11y.js';

const props = defineProps({
  open: { type: Boolean, default: false },
  record: { type: Object, default: null },
  records: { type: Array, default: () => [] },
  rules: { type: Array, default: () => [] },
});
const emit = defineEmits(['close', 'save', 'remove']);

const keyword = ref('');
const category = ref('其他');
const panel = ref(null);

useDialogA11y(
  () => props.open,
  panel,
  () => emit('close'),
);

// 当前这笔记录实际命中的规则（可能是更短的关键字），编辑时直接改这一条
const matchedRule = computed(() => (props.record ? matchCategoryRule(props.record, props.rules) : null));

watch(
  () => [props.open, props.record],
  () => {
    if (!props.open || !props.record) return;
    const rule = matchCategoryRule(props.record, props.rules);
    keyword.value = rule ? rule.keyword : props.record.counterparty || '';
    category.value = rule ? rule.category : props.record.category || '其他';
  },
  { immediate: true },
);

const count = computed(() => countRuleMatches(props.records, keyword.value));
const canSave = computed(() => keyword.value.trim() && category.value && count.value > 0);

function save() {
  if (!canSave.value) return;
  emit('save', {
    keyword: keyword.value.trim(),
    category: category.value,
    replaceId: matchedRule.value ? matchedRule.value.id : '',
  });
}

function remove() {
  if (!matchedRule.value) return;
  emit('remove', matchedRule.value.id);
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="open" class="modal-layer">
        <div class="modal-backdrop" @click="emit('close')"></div>
        <div ref="panel" class="modal" tabindex="-1" role="dialog" aria-modal="true" aria-label="标记分类">
          <header class="modal-head">
            <div>
              <h2>标记分类</h2>
              <p class="modal-sub" :title="record?.counterparty">{{ record?.counterparty || '这个对方' }}</p>
            </div>
            <button type="button" class="btn btn-icon" aria-label="关闭" @click="emit('close')">×</button>
          </header>

          <div class="modal-body">
            <label class="field">
              <span>交易对方完全等于</span>
              <input v-model="keyword" type="text" placeholder="完整名称，比如「好味面馆上海一分店」" />
            </label>
            <p class="field-hint">只影响名字完全相同的记录；「王」不会命中「老王商店」。连锁门店请分别标记。</p>

            <label class="field">
              <span>归到哪个分类</span>
              <select v-model="category">
                <option v-for="name in CATEGORY_OPTIONS" :key="name" :value="name">{{ name }}</option>
              </select>
            </label>

            <p class="mark-count" :class="{ 'is-empty': !count }">
              {{ count ? `会改 ${count} 笔记录（含其他时间和来源）` : '没有找到包含这段文字的记录' }}
            </p>
            <p class="field-hint">标记只保存在本机，以后重新导入账单也会继续生效。</p>
          </div>

          <footer class="modal-foot">
            <button v-if="matchedRule" type="button" class="btn btn-ghost" @click="remove">取消这个标记</button>
            <span class="modal-spacer"></span>
            <button type="button" class="btn" @click="emit('close')">返回</button>
            <button type="button" class="btn btn-primary" :disabled="!canSave" @click="save">保存标记</button>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>