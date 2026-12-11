<script setup>
import { fmtMoney } from '../../utils/format.js';

defineProps({ rows: { type: Array, default: () => [] } });
</script>

<template>
  <section class="card">
    <div class="section-head"><h2>收入结构</h2><span class="hint">工资、利息和退回的钱分开看</span></div>
    <table class="stat-table">
      <thead>
        <tr>
          <th>类型</th>
          <th class="num">金额</th>
          <th class="share-col share-text">占比</th>
          <th class="num">笔数</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.name" class="stat-row">
          <td>{{ row.name }}</td>
          <td class="num stat-amount">{{ fmtMoney(row.amount) }}</td>
          <td class="share-col share-text">{{ Math.round(row.share * 100) }}%</td>
          <td class="num">{{ row.count }}</td>
        </tr>
        <tr v-if="!rows.length">
          <td colspan="4" class="stat-note">这个期间还没有收入。</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>