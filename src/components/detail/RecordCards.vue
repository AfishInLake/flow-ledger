<script setup>
import EmptyState from '@/components/feedback/EmptyState.vue';
import { fmtRecordTime, fmtMoney } from '@/utils/format.js';
import { sourceText } from '@/lib/sources.js';

defineProps({
  rows: { type: Array, default: () => [] },
});

const emit = defineEmits(['mark', 'open']);

const dirLabel = { expense: '支出', income: '收入', neutral: '不计入收支' };
</script>

<template>
  <div>
    <EmptyState v-if="!rows.length" text="没有符合条件的记录" />
    <ul v-else class="record-cards">
      <li
        v-for="(row, index) in rows"
        :key="`${row.source}-${row.id}-${index}`"
        class="record-card is-openable"
        tabindex="0"
        :aria-label="`${row.counterparty || '未知对方'} ${fmtMoney(row.amount)}，查看详情`"
        @click="emit('open', row)"
        @keydown.enter.prevent="emit('open', row)"
      >
        <div class="rc-top">
          <span class="rc-name">{{ row.counterparty || '未知对方' }}</span>
          <span
            class="rc-amount"
            :class="row.direction === 'income' ? 'tone-income' : row.direction === 'expense' ? 'tone-expense' : ''"
          >
            {{ row.direction === 'income' ? '+' : row.direction === 'expense' ? '−' : '' }}{{ fmtMoney(row.amount) }}
          </span>
        </div>
        <div class="rc-meta">
          <span class="tag" :class="row.isRefund ? 'neutral' : row.direction">
            {{ row.isRefund ? '退款' : dirLabel[row.direction] }}
          </span>
          <span v-if="row.excludedFromSpend" class="badge-excluded">不计入</span>
          <span>{{ sourceText(row.source) }}</span>
          <button
            type="button"
            class="cat-mark"
            :class="{ 'is-manual': row.categoryRule }"
            :title="row.categoryRule ? '手动标记的分类，点击修改' : '点击给这个对方标记分类'"
            @click.stop="emit('mark', row)"
          >{{ row.category }}</button>
          <span v-for="tag in row.tags || []" :key="tag" class="rc-tag">{{ tag }}</span>
        </div>
        <p v-if="row.item" class="rc-item">{{ row.item }}</p>
        <p class="rc-time">{{ fmtRecordTime(row) }}<template v-if="row.method"> · {{ row.method }}</template></p>
      </li>
    </ul>
  </div>
</template>