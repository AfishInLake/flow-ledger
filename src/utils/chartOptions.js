import { fmtMoneyShort, pad2, round2 } from './format.js';

const TEXT = { color: '#8B8375', fontSize: 11 };
const TEXT_SM = { color: '#948B7C', fontSize: 10 };
const AXIS_LINE = { lineStyle: { color: '#D9D2C3' } };
const SPLIT_LINE = { lineStyle: { color: '#EDE7DA' } };
const LEGEND = { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: TEXT };
const GRID = { left: 62, right: 20, top: 36, bottom: 30 };

const COLOR = {
  income: '#3E6B53',
  expense: '#A03A30',
  expenseHeavy: '#7C2A23',
  expenseBar: '#C99A8E',
  brand: '#2B2722',
  rank: '#A85A4E',
  rankAlt: '#9A9184',
};

// 标点标签：上千只留整数，不到一块钱的余额别被四舍五入成 ¥0
const markMoney = (value) =>
  Math.abs(Number(value) || 0) >= 1000 ? fmtMoneyShort(value) : `${value < 0 ? '-¥' : '¥'}${Math.abs(Number(value) || 0).toFixed(2)}`;

const moneyTooltip = (params) => {
  const list = Array.isArray(params) ? params : [params];
  const head = list[0]?.axisValueLabel ?? list[0]?.name ?? '';
  const lines = list.map((item) => `${item.marker}${item.seriesName}：${fmtMoneyShort(item.value)}`);
  return [head, ...lines].join('<br>');
};

export function monthlyOption(rows) {
  return {
    grid: GRID,
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: moneyTooltip },
    legend: LEGEND,
    xAxis: {
      type: 'category',
      data: rows.map((row) => row.label),
      axisLine: AXIS_LINE,
      axisTick: { show: false },
      axisLabel: TEXT,
    },
    yAxis: { type: 'value', splitLine: SPLIT_LINE, axisLabel: { ...TEXT_SM, formatter: fmtMoneyShort } },
    series: [
      {
        name: '收入',
        type: 'bar',
        barMaxWidth: 16,
        itemStyle: { color: COLOR.income, borderRadius: [4, 4, 0, 0] },
        data: rows.map((row) => row.income),
      },
      {
        name: '支出',
        type: 'bar',
        barMaxWidth: 16,
        itemStyle: { color: COLOR.expense, borderRadius: [4, 4, 0, 0] },
        data: rows.map((row) => row.expense),
      },
    ],
  };
}

export function dailyOption(rows) {
  return {
    grid: GRID,
    tooltip: { trigger: 'axis', formatter: moneyTooltip },
    legend: LEGEND,
    xAxis: {
      type: 'category',
      data: rows.map((row) => row.date),
      axisLine: AXIS_LINE,
      axisTick: { show: false },
      axisLabel: { ...TEXT_SM, hideOverlap: true },
    },
    yAxis: { type: 'value', splitLine: SPLIT_LINE, axisLabel: { ...TEXT_SM, formatter: fmtMoneyShort } },
    series: [
      {
        name: '当日支出',
        type: 'bar',
        barMaxWidth: 10,
        itemStyle: { color: COLOR.expenseBar },
        data: rows.map((row) => ({
          value: row.expense,
          itemStyle: { color: row.expense > 1000 ? COLOR.expenseHeavy : COLOR.expenseBar },
        })),
      },
      {
        name: '7 日均线',
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, color: COLOR.brand },
        itemStyle: { color: COLOR.brand },
        data: rows.map((row) => row.ma7),
      },
    ],
  };
}

export function cumulativeOption(rows) {
  return {
    grid: { ...GRID, left: 70, top: 20 },
    tooltip: {
      trigger: 'axis',
      formatter: (params) => {
        const item = Array.isArray(params) ? params[0] : params;
        return `${item.axisValue}<br>${item.marker}累计结余：${fmtMoneyShort(item.value)}`;
      },
    },
    xAxis: {
      type: 'category',
      data: rows.map((row) => row.date),
      axisLine: AXIS_LINE,
      axisTick: { show: false },
      axisLabel: { ...TEXT_SM, hideOverlap: true },
    },
    yAxis: { type: 'value', splitLine: SPLIT_LINE, axisLabel: { ...TEXT_SM, formatter: fmtMoneyShort } },
    series: [
      {
        name: '累计结余',
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, color: COLOR.income },
        itemStyle: { color: COLOR.income },
        areaStyle: { color: 'rgba(62,107,83,.10)' },
        data: rows.map((row) => row.value),
      },
    ],
  };
}

// 银行账本的联机余额：不强制从 0 开始，否则几千块的波动会被压成一条直线
export function balanceOption(rows) {
  return {
    grid: { ...GRID, left: 70, top: 20 },
    tooltip: {
      trigger: 'axis',
      formatter: (params) => {
        const item = Array.isArray(params) ? params[0] : params;
        return `${item.axisValue}<br>${item.marker}联机余额：${fmtMoneyShort(item.value)}`;
      },
    },
    xAxis: {
      type: 'category',
      data: rows.map((row) => row.date),
      axisLine: AXIS_LINE,
      axisTick: { show: false },
      axisLabel: { ...TEXT_SM, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      scale: true,
      splitLine: SPLIT_LINE,
      axisLabel: { ...TEXT_SM, formatter: fmtMoneyShort },
    },
    series: [
      {
        name: '联机余额',
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, color: COLOR.brand },
        itemStyle: { color: COLOR.brand },
        areaStyle: { color: 'rgba(43,39,34,.08)' },
        data: rows.map((row) => row.balance),
        markPoint: {
          symbol: 'circle',
          symbolSize: 7,
          label: { position: 'top', fontSize: 10, color: TEXT_SM.color, formatter: (item) => markMoney(item.value) },
          data: [
            { type: 'max', name: '最高', itemStyle: { color: COLOR.income } },
            { type: 'min', name: '最低', label: { position: 'right' }, itemStyle: { color: COLOR.expense } },
          ],
        },
      },
    ],
  };
}

// 复盘图和下月预测图同一套画法：实际余额实线打底，预测虚线叠加，
// 预测的低点和月末各标一个点——只是这里对比的是过去的预测。
export function settlementOption(rows) {
  const low = rows.reduce((min, row) => (row.base < min.base ? row : min), rows[0]);
  const last = rows.at(-1);

  return {
    grid: { ...GRID, left: 70, top: 28, right: 24 },
    tooltip: { trigger: 'axis', formatter: moneyTooltip },
    legend: { ...LEGEND, data: ['实际余额', '预测'] },
    xAxis: {
      type: 'category',
      data: rows.map((row) => row.date.slice(5)),
      axisLine: AXIS_LINE,
      axisTick: { show: false },
      axisLabel: { ...TEXT_SM, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      scale: true,
      splitLine: SPLIT_LINE,
      axisLabel: { ...TEXT_SM, formatter: fmtMoneyShort },
    },
    series: [
      {
        name: '实际余额',
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, color: COLOR.brand },
        itemStyle: { color: COLOR.brand },
        areaStyle: { color: 'rgba(43,39,34,.06)' },
        data: rows.map((row) => row.actual),
      },
      {
        name: '预测',
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, type: 'dashed', color: COLOR.rank },
        itemStyle: { color: COLOR.rank },
        data: rows.map((row) => row.base),
        markPoint: {
          symbol: 'circle',
          symbolSize: 7,
          // 低点旁边就是工资跳升的黑线，文字加一圈底色，压在线上也看得清
          label: {
            position: 'top',
            fontSize: 10,
            color: TEXT_SM.color,
            textBorderColor: 'rgba(255,253,249,.95)',
            textBorderWidth: 3,
            formatter: (item) => markMoney(item.value),
          },
          data: [
            {
              name: '预测低点',
              // 横轴是 MM-DD，coord 也得用同一个格式
              coord: [low.date.slice(5), low.base],
              value: low.base,
              // 低点边上就是工资跳升的黑线，标签往左让开
              label: { position: 'left' },
              itemStyle: { color: COLOR.expense },
            },
            {
              name: '月末',
              coord: [last.date.slice(5), last.base],
              value: last.base,
              label: { position: 'bottom' },
              itemStyle: { color: COLOR.income },
            },
          ],
        },
      },
    ],
  };
}

// 历史余额实线 + 未来 31 天虚线，谷底和月末各标一个点
export function forecastOption(history, forecast) {
  const historyDates = history.map((row) => row.date);
  const futureDates = forecast.path.map((row) => row.date);
  const lastBalance = history.length ? history.at(-1).balance : forecast.startBalance;

  const historyData = [...history.map((row) => row.balance), ...futureDates.map(() => null)];
  const futureData = [
    ...historyDates.slice(0, -1).map(() => null),
    historyDates.length ? lastBalance : null,
    ...forecast.path.map((row) => row.balance),
  ];

  return {
    grid: { ...GRID, left: 70, top: 28, right: 24 },
    tooltip: { trigger: 'axis', formatter: moneyTooltip },
    legend: { ...LEGEND, data: ['历史余额', '预测'] },
    xAxis: {
      type: 'category',
      data: [...historyDates, ...futureDates],
      axisLine: AXIS_LINE,
      axisTick: { show: false },
      axisLabel: { ...TEXT_SM, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      // scale 只是尽量不包含 0：ECharts 6 的等距刻度可能仍会从 0 起，这里不强求
      scale: true,
      splitLine: SPLIT_LINE,
      axisLabel: { ...TEXT_SM, formatter: fmtMoneyShort },
    },
    series: [
      {
        name: '历史余额',
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, color: COLOR.brand },
        itemStyle: { color: COLOR.brand },
        areaStyle: { color: 'rgba(43,39,34,.06)' },
        data: historyData,
      },
      {
        name: '预测',
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, type: 'dashed', color: COLOR.rank },
        itemStyle: { color: COLOR.rank },
        data: futureData,
        markPoint: {
          symbol: 'circle',
          symbolSize: 7,
          label: { position: 'top', fontSize: 10, color: TEXT_SM.color, formatter: (item) => markMoney(item.value) },
          data: [
            {
              name: '预测低点',
              coord: [forecast.low.date, forecast.low.balance],
              // coord 型标点不带 value 时 formatter 拿到 0，标签会写成 ¥0
              value: forecast.low.balance,
              label: { position: 'bottom' },
              itemStyle: { color: COLOR.expense },
            },
            {
              name: '月末',
              coord: [forecast.end.date, forecast.end.balance],
              value: forecast.end.balance,
              // 月末点在右缘，标签放下面才不会被虚线盖住
              label: { position: 'bottom' },
              itemStyle: { color: COLOR.income },
            },
          ],
        },
      },
    ],
  };
}

const CATEGORY_COLOR = {
  餐饮: '#C07A4E',
  买菜生鲜: '#7D9668',
  交通出行: '#6E86A8',
  居住: '#8A7396',
  购物: '#B3677E',
  数码云服务: '#5F9097',
  娱乐: '#C2A05A',
  医疗健康: '#A03A30',
  通讯: '#8C8A82',
  学习办公: '#7E9BAE',
  人情往来: '#A87A96',
  转账红包: '#B3ACA0',
  投资理财: '#8FA697',
  提现还款: '#A9A294',
  退款: '#C0B6B0',
  其他: '#B8B1A5',
};
const EXTRA_COLORS = ['#8FA6B4', '#C9A6A0', '#A8B99B', '#C4B48E', '#9C9FC7'];

export function dailyStackOption(rows, categoryNames, { window = 30 } = {}) {
  const shown = categoryNames.filter((name) => name !== '其他');
  const top = shown.slice(0, 7);
  const rest = shown.slice(7);
  const hasOther = rest.length > 0 || categoryNames.includes('其他');
  const names = hasOther ? [...top, '其余几类'] : top;

  const valueOf = (row, name) => {
    if (name === '其余几类') {
      const keys = [...rest, '其他'];
      return round2(keys.reduce((sum, key) => sum + (row.parts[key] || 0), 0));
    }
    return row.parts[name] || 0;
  };

  const startValue = Math.max(0, rows.length - window);
  const colorOf = (name, index) => CATEGORY_COLOR[name] || EXTRA_COLORS[index % EXTRA_COLORS.length];

  return {
    grid: { left: 62, right: 18, top: 46, bottom: 64 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params) => {
        const items = (Array.isArray(params) ? params : [params])
          .filter((item) => item.value > 0)
          .sort((a, b) => b.value - a.value);
        if (!items.length) return '';
        const total = items.reduce((sum, item) => sum + item.value, 0);
        const lines = items
          .slice(0, 6)
          .map((item) => `${item.marker}${item.seriesName}：${fmtMoneyShort(item.value)}`);
        if (items.length > 6) lines.push(`…还有 ${items.length - 6} 类`);
        return [`<b>${items[0].axisValueLabel}</b> 共 ${fmtMoneyShort(total)}`, ...lines].join('<br>');
      },
    },
    legend: {
      type: 'scroll',
      top: 0,
      left: 0,
      right: 0,
      itemWidth: 10,
      itemHeight: 10,
      textStyle: TEXT,
    },
    dataZoom: [
      { type: 'inside', startValue, endValue: rows.length - 1, minValueSpan: 7 },
      {
        type: 'slider',
        startValue,
        endValue: rows.length - 1,
        minValueSpan: 7,
        height: 16,
        bottom: 6,
        borderColor: '#E0D9CA',
        fillerColor: 'rgba(160,58,48,.06)',
        handleSize: '90%',
        showDetail: false,
      },
    ],
    xAxis: {
      type: 'category',
      data: rows.map((row) => row.date),
      axisLine: AXIS_LINE,
      axisTick: { show: false },
      axisLabel: { ...TEXT_SM, hideOverlap: true },
    },
    yAxis: { type: 'value', splitLine: SPLIT_LINE, axisLabel: { ...TEXT_SM, formatter: fmtMoneyShort } },
    series: names.map((name, index) => ({
      name,
      type: 'bar',
      stack: 'daily',
      barMaxWidth: 14,
      emphasis: { focus: 'series' },
      itemStyle: { color: colorOf(name, index) },
      data: rows.map((row) => valueOf(row, name)),
    })),
  };
}

export function rankOption(rows, { color = COLOR.rank } = {}) {
  const ordered = [...rows].reverse();
  return {
    grid: { left: 132, right: 72, top: 8, bottom: 8 },
    tooltip: {
      trigger: 'item',
      formatter: (params) =>
        `${params.name}<br/>${params.marker}${fmtMoneyShort(params.value)} · ${params.data.count} 笔`,
    },
    xAxis: { type: 'value', show: false },
    yAxis: {
      type: 'category',
      data: ordered.map((row) => row.name),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#4E483E', fontSize: 11, width: 118, overflow: 'truncate' },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 14,
        itemStyle: { color, borderRadius: [0, 4, 4, 0] },
        label: {
          show: true,
          position: 'right',
          formatter: (params) => fmtMoneyShort(params.value),
          color: '#948B7C',
          fontSize: 10,
        },
        data: ordered.map((row) => ({ value: row.amount, count: row.count })),
      },
    ],
  };
}

export function methodPieOption(rows) {
  const palette = ['#A85A4E', '#C07A4E', '#C2A05A', '#7D9668', '#5F9097', '#6E86A8', '#8A7396', '#B3677E'];
  return {
    color: palette,
    tooltip: {
      trigger: 'item',
      formatter: (params) =>
        `${params.name}<br/>${params.marker}${fmtMoneyShort(params.value)}（${params.percent}%）· ${params.data.count} 笔`,
    },
    legend: {
      orient: 'vertical',
      right: 8,
      top: 'middle',
      itemWidth: 10,
      itemHeight: 10,
      textStyle: TEXT,
    },
    series: [
      {
        type: 'pie',
        radius: ['46%', '70%'],
        center: ['36%', '50%'],
        avoidLabelOverlap: true,
        itemStyle: { borderColor: '#fff', borderWidth: 2 },
        label: { show: false },
        emphasis: { label: { show: true, fontSize: 12, formatter: '{b}\n{d}%' } },
        data: rows.map((row) => ({ name: row.name, value: row.amount, count: row.count })),
      },
    ],
  };
}

// 日历热力：一个月一行、一天一格，像翻墙上的月历
export const HEAT_COLORS = ['#F2E8DE', '#E3C2B6', '#C98B7A', '#A03A30', '#6E241D'];

export function calendarOption(rows) {
  const months = [...new Set(rows.map((row) => row.date.slice(0, 7)))].sort();
  const byDate = new Map(rows.map((row) => [row.date, row.expense]));
  // 每个月从 1 号补到月末，整行铺满，不会缺一块
  const data = [];
  months.forEach((month, monthIndex) => {
    const totalDays = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
    for (let day = 1; day <= totalDays; day++) {
      data.push([day - 1, monthIndex, round2(byDate.get(`${month}-${pad2(day)}`) || 0)]);
    }
  });
  const max = Math.max(1, ...rows.map((row) => row.expense));
  return {
    tooltip: {
      trigger: 'item',
      formatter: (params) => {
        const [dayIndex, monthIndex, value] = params.value;
        return `${months[monthIndex]}-${pad2(dayIndex + 1)}<br/>支出 ${fmtMoneyShort(value)}`;
      },
    },
    grid: { left: 46, right: 12, top: 6, bottom: 24 },
    xAxis: {
      type: 'category',
      data: Array.from({ length: 31 }, (_, index) => String(index + 1)),
      axisLine: AXIS_LINE,
      axisTick: { show: false },
      axisLabel: { ...TEXT_SM, interval: 4 },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: months.map((month) => `${Number(month.slice(5))}月`),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: TEXT,
    },
    // 色带不用 ECharts 自带的图例：手机上图例会错位，改成组件里自己的小色带
    visualMap: {
      show: false,
      min: 0,
      max,
      inRange: { color: HEAT_COLORS },
    },
    series: [
      {
        type: 'heatmap',
        data,
        itemStyle: { borderColor: '#FFFDF8', borderWidth: 2, borderRadius: 2 },
        label: { show: false },
        emphasis: { itemStyle: { borderColor: '#A03A30', borderWidth: 1 } },
      },
    ],
  };
}

// 单笔金额分布：柱高是笔数，提示里带金额，看「小笔多还是大笔大」
export function bucketOption(rows) {
  return {
    grid: { left: 10, right: 12, top: 30, bottom: 26 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params) => {
        const item = Array.isArray(params) ? params[0] : params;
        const data = item.data || {};
        return [`<b>${data.name || item.name}</b>`, `${fmtMoneyShort(data.amount)} · ${item.value} 笔`].join(
          '<br/>',
        );
      },
    },
    xAxis: {
      type: 'category',
      data: rows.map((row) => row.short),
      axisLine: AXIS_LINE,
      axisTick: { show: false },
      axisLabel: { ...TEXT_SM, interval: 0 },
    },
    yAxis: { type: 'value', show: false },
    series: [
      {
        type: 'bar',
        barMaxWidth: 36,
        itemStyle: { color: COLOR.expenseBar, borderRadius: [3, 3, 0, 0] },
        label: { show: true, position: 'top', formatter: '{c} 笔', color: '#8B8375', fontSize: 10 },
        data: rows.map((row) => ({ value: row.count, name: row.name, amount: row.amount })),
      },
    ],
  };
}

// 时段分布：从上到下按一天的时间顺序排，最高的那段用朱砂红
export function hourOption(rows) {
  const peak = rows.reduce((max, row) => (row.amount > max.amount ? row : max), rows[0] || { amount: 0 });
  return {
    grid: { left: 104, right: 64, top: 8, bottom: 8 },
    tooltip: {
      trigger: 'item',
      formatter: (params) => `${params.name}<br/>${fmtMoneyShort(params.value)} · ${params.data.count} 笔`,
    },
    xAxis: { type: 'value', show: false },
    yAxis: {
      type: 'category',
      inverse: true,
      data: rows.map((row) => row.name),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#4E483E', fontSize: 11 },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 14,
        data: rows.map((row) => ({ value: row.amount, count: row.count, name: row.name })),
        itemStyle: {
          borderRadius: [0, 4, 4, 0],
          color: (params) => (params.name === peak.name ? COLOR.expense : COLOR.expenseBar),
        },
        label: {
          show: true,
          position: 'right',
          formatter: (params) => fmtMoneyShort(params.value),
          color: '#948B7C',
          fontSize: 10,
        },
      },
    ],
  };
}

// 一周七天：只高亮花得最多的那天，其余用浅红
export function weekdayOption(rows) {
  const peak = rows.reduce((max, row) => (row.amount > max.amount ? row : max), rows[0] || { amount: 0 });
  return {
    grid: { left: 58, right: 14, top: 26, bottom: 26 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params) => {
        const item = Array.isArray(params) ? params[0] : params;
        const data = item.data || {};
        return [
          `<b>${item.name}</b>`,
          `${fmtMoneyShort(data.value)} · ${data.count} 笔`,
          `平均每笔 ${fmtMoneyShort(data.avg)}`,
        ].join('<br/>');
      },
    },
    xAxis: {
      type: 'category',
      data: rows.map((row) => row.name),
      axisLine: AXIS_LINE,
      axisTick: { show: false },
      axisLabel: TEXT,
    },
    yAxis: { type: 'value', splitLine: SPLIT_LINE, axisLabel: { ...TEXT_SM, formatter: fmtMoneyShort } },
    series: [
      {
        type: 'bar',
        barMaxWidth: 26,
        data: rows.map((row) => ({ value: row.amount, count: row.count, avg: row.avg, name: row.name })),
        itemStyle: {
          borderRadius: [3, 3, 0, 0],
          color: (params) => (params.name === peak.name ? COLOR.expense : COLOR.expenseBar),
        },
      },
    ],
  };
}

const shortDay = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return `${date.getMonth() + 1}/${date.getDate()}`;
};

// 最贵的几笔 / 大额收支：一笔一条，长度就是金额
export function bigBarsOption(rows, { color = COLOR.expense } = {}) {
  const ordered = [...rows].reverse();
  return {
    grid: { left: 142, right: 74, top: 6, bottom: 6 },
    tooltip: {
      trigger: 'item',
      formatter: (params) => `${params.name}<br/>${fmtMoneyShort(params.value)}<br/>${params.data.sub}`,
    },
    xAxis: { type: 'value', show: false },
    yAxis: {
      type: 'category',
      data: ordered.map((row) => row.counterparty || '未知对方'),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#4E483E', fontSize: 11, width: 126, overflow: 'truncate' },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 14,
        itemStyle: { color, borderRadius: [0, 4, 4, 0] },
        label: {
          show: true,
          position: 'right',
          formatter: (params) => fmtMoneyShort(params.value),
          color: '#948B7C',
          fontSize: 10,
        },
        data: ordered.map((row) => ({
          value: row.amount,
          sub: `${row.category || '其他'} · ${shortDay(row.time)}`,
        })),
      },
    ],
  };
}