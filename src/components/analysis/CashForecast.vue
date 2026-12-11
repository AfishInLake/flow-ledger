<script setup>
import { computed } from 'vue';
import ChartCard from '@/components/charts/ChartCard.vue';
import BaseChart from '@/components/charts/BaseChart.vue';
import { forecastOption, settlementOption } from '@/utils/chartOptions.js';
import { fmtMoney } from '@/utils/format.js';

const props = defineProps({
  history: { type: Array, default: () => [] },
  forecast: { type: Object, required: true },
  backtest: { type: Object, default: null },
});

const option = computed(() => forecastOption(props.history, props.forecast));
const backtestChart = computed(() => (props.backtest ? settlementOption(props.backtest.rows) : null));

// 月末实际落在区间里算命中；落到带外先提示，偏离超过一个带宽才标红
const endState = computed(() => {
  const end = props.backtest?.end;
  if (!end) return { tone: '', text: '' };
  if (end.actual >= end.from && end.actual <= end.to) return { tone: 'error-good', text: '落在预测区间内' };
  const width = Math.max(end.to - end.from, 1);
  if (end.actual > end.to) {
    const over = end.actual - end.to;
    return { tone: over > width ? 'error-bad' : 'error-warn', text: `高出区间 ${fmtMoney(over)}` };
  }
  const under = end.from - end.actual;
  return { tone: under > width ? 'error-bad' : 'error-warn', text: `低于区间 ${fmtMoney(under)}` };
});

// 预测期是从最后一笔流水的次日算起，不是电脑上的今天
const md = (key) => key.slice(5).replace('-', '/');
// 固定项可能是每月、每季度或每年：日号只写「前后」，间隔写清楚
const cadence = (item, suffix = '') =>
  `${item.intervalMonths > 1 ? `每 ${item.intervalMonths} 个月` : '每月'} ${item.dayOfMonth} 日前后${suffix}`;
</script>

<template>
  <ChartCard title="下月现金流预测" hint="固定项 + 近 60 天中位数，从最后一笔流水往后推 31 天">
    <div class="metric-strip forecast-metrics">
      <div class="metric-card">
        <span class="metric-label">预计支出</span>
        <strong class="metric-value">{{ fmtMoney(forecast.monthlyTotal) }}</strong>
        <small class="metric-sub">
          {{ md(forecast.startDate) }} ~ {{ md(forecast.endDate) }} · {{ forecast.days }} 天{{ forecast.accounts > 1 ? ` · ${forecast.accounts} 张卡合计` : '' }}
        </small>
      </div>
      <div class="metric-card">
        <span class="metric-label">发薪前最低</span>
        <strong class="metric-value">{{ fmtMoney(forecast.low.balance) }}</strong>
        <small class="metric-sub">{{ forecast.low.date }}</small>
      </div>
      <div class="metric-card">
        <span class="metric-label">月末预计余额</span>
        <strong class="metric-value">{{ fmtMoney(forecast.end.balance) }}</strong>
        <small class="metric-sub">{{ forecast.end.date }}</small>
      </div>
    </div>

    <BaseChart :option="option" height="260px" />

    <table class="stat-table">
      <thead>
        <tr>
          <th>项目</th>
          <th>依据</th>
          <th class="num">金额</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(item, index) in forecast.fixed" :key="`fixed-${index}-${item.name}`" class="stat-row">
          <td>{{ item.name }}</td>
          <td class="stat-note">{{ cadence(item) }}</td>
          <td class="num stat-amount">{{ fmtMoney(item.amount) }}</td>
        </tr>
        <tr v-for="(item, index) in forecast.income" :key="`income-${index}-${item.name}`" class="stat-row">
          <td>{{ item.name }}</td>
          <td class="stat-note">{{ cadence(item, item.variable ? '入账（浮动）' : '入账') }}</td>
          <td class="num stat-amount forecast-income">+{{ fmtMoney(item.amount) }}</td>
        </tr>
        <tr class="stat-row">
          <td>日常</td>
          <td class="stat-note">{{ fmtMoney(forecast.variable.daily) }} / 天 × {{ forecast.days }} 天（中位数）</td>
          <td class="num stat-amount">{{ fmtMoney(forecast.variable.total) }}</td>
        </tr>
        <tr class="stat-row">
          <td>一次性</td>
          <td class="stat-note">近 90 天单笔 ≥300 的非固定支出，按月摊</td>
          <td class="num stat-amount">{{ fmtMoney(forecast.buffer.monthly) }}</td>
        </tr>
        <tr v-if="forecast.transfer.monthly > 0" class="stat-row">
          <td>转账（净）</td>
          <td class="stat-note">近 90 天转出后退回的净额，按月摊</td>
          <td class="num stat-amount">{{ fmtMoney(forecast.transfer.monthly) }}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr class="forecast-total">
          <td>合计支出</td>
          <td class="stat-note">含净转账；房租等固定项按识别到的节奏计入</td>
          <td class="num">{{ fmtMoney(forecast.monthlyTotal) }}</td>
        </tr>
      </tfoot>
    </table>

    <ul class="forecast-scenarios">
      <li v-for="item in forecast.scenarios" :key="item.key" class="forecast-scenario">
        <span>{{ item.label }}</span>
        <strong>{{ fmtMoney(item.monthly) }}</strong>
        <small>月末 {{ fmtMoney(item.end.balance) }} · 最低 {{ fmtMoney(item.low.balance) }}</small>
      </li>
    </ul>

    <p class="chart-note">
      固定项认「同一对方、金额相近、同一天号」的记录，连续两个月对得上也算，每季度/每年的也能认；日常取每日支出的中位数，所以偶尔一笔大额不会把预测抬高。
      一次性支出和转账按 90 天摊成月均，没有固定日期，图上按天平均扣减。预测基于 {{ forecast.startDate }} 之前的流水，换工作、搬家这类变化不会自动预知。
    </p>

    <section v-if="backtest" class="forecast-backtest">
      <div class="forecast-backtest-head">
        <h4>上月复盘</h4>
        <span class="chart-note">{{ md(backtest.startDate) }} ~ {{ md(backtest.endDate) }} · 上月整月回测，训练只用当时看得到的流水{{ backtest.accounts > 1 ? `，${backtest.accounts} 张卡合计` : '' }}</span>
      </div>
      <div class="metric-strip forecast-metrics">
        <div class="metric-card">
          <span class="metric-label">预测结算区间</span>
          <strong class="metric-value is-range">
            <span class="range-part">{{ fmtMoney(backtest.end.from) }}</span>
            <span class="range-part">&nbsp;~&nbsp;{{ fmtMoney(backtest.end.to) }}</span>
          </strong>
          <small class="metric-sub">月末余额 · 省着花 ~ 继续大手两档</small>
        </div>
        <div class="metric-card">
          <span class="metric-label">实际月末结算</span>
          <strong class="metric-value" :class="endState.tone">{{ fmtMoney(backtest.end.actual) }}</strong>
          <small class="metric-sub">{{ md(backtest.end.date) }} · {{ endState.text }}</small>
        </div>
        <div class="metric-card">
          <span class="metric-label">最低余额</span>
          <strong class="metric-value">{{ fmtMoney(backtest.low.actual.balance) }}</strong>
          <small class="metric-sub">实际 {{ md(backtest.low.actual.date) }} · 预测 {{ fmtMoney(backtest.low.planned.balance) }}</small>
        </div>
      </div>
      <BaseChart v-if="backtestChart" :option="backtestChart" height="240px" />
      <p class="chart-note">
        实线是每天结算后的真实余额，虚线是模型当时预测的余额（和上面的预测图同一套画法），点标的是当时的预测低点和月末；没有流水的日子沿用前一天。复盘只用当时看得到的流水：连续两个月、日期金额都对得上的工资或房租会提前算进来，但之后才发生的事（换工作、临时转账）看不到。
      </p>
    </section>
  </ChartCard>
</template>