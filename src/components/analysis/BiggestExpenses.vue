<script setup>
import { computed } from 'vue';
import StatsCard from '@/components/layout/StatsCard.vue';
import BaseChart from '@/components/charts/BaseChart.vue';
import { bigBarsOption } from '@/utils/chartOptions.js';
import { fmtMoney } from '@/utils/format.js';
import { fmtDay } from '@/lib/period.js';

const props = defineProps({
  rows: { type: Array, default: () => [] },
});

const option = computed(() => bigBarsOption(props.rows));
const height = computed(() => `${Math.max(190, props.rows.length * 34 + 16)}px`);
</script>

<template>
  <StatsCard title="最贵的几笔" hint="按单笔金额排序" :empty="!rows.length">
    <template #table>
      <ol class="big-list">
        <li v-for="(row, index) in rows" :key="`${row.source}-${row.id}-${index}`" class="big-item">
          <span class="big-rank">{{ index + 1 }}</span>
          <div class="big-main">
            <b>{{ row.counterparty || '未知对方' }}</b>
            <small>{{ row.category }} · {{ fmtDay(row.time) }}</small>
          </div>
          <span class="big-amount">{{ fmtMoney(row.amount) }}</span>
        </li>
      </ol>
    </template>
    <template #chart>
      <BaseChart :option="option" :height="height" />
      <p class="chart-note">只看金额最高的几笔，长度就是这一笔的金额。</p>
    </template>
  </StatsCard>
</template>