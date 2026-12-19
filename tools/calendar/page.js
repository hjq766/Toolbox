import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on } from '../../public/scripts/utils/dom.js';
import { daySchedule, hasStatutoryDates, holidaySource } from '../_shared/cn-workdays.js?v=20261108-notice';
import { closePicker, createPicker, MONTHS } from '../_shared/picker.js?v=20261205-modal-unified';

mountToolHeader();

const now   = new Date();
const TODAY = { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };

let vY = TODAY.y, vM = TODAY.m - 1;
let sel = { ...TODAY };

const body   = $('[data-body]');
const title  = $('[data-title]');
const detail = $('[data-detail]');
const holidayLegend = $('[data-holiday-legend]');
const holidayLink = $('[data-holiday-source]');

const scheduleLabels = {
  statutory: { mark: '法', label: '法定假日' },
  rest: { mark: '休', label: '假期休息日' },
  work: { mark: '班', label: '调休补班' },
};

/* ======== 月历 ======== */

function render() {
  title.textContent = `${vY} 年 ${vM + 1} 月`;
  const showSchedule = hasStatutoryDates(vY);
  holidayLegend.hidden = !showSchedule;
  if (showSchedule) {
    holidayLink.href = holidaySource(vY);
    holidayLink.textContent = `查看 ${vY} 年放假调休通知`;
  }
  const pad = new Date(vY, vM, 1).getDay();
  const len = new Date(vY, vM + 1, 0).getDate();
  let h = '';
  for (let i = 0; i < pad; i++) h += '<i></i>';
  for (let d = 1; d <= len; d++) {
    const info = calendar.solar2lunar(vY, vM + 1, d);
    const cls  = (vY === TODAY.y && vM + 1 === TODAY.m && d === TODAY.d ? ' today' : '')
               + (vY === sel.y && vM + 1 === sel.m && d === sel.d ? ' sel' : '');
    const parts = [];
    if (info.festival)      parts.push(`<span class="${info.festivalImportant ? 'f' : 'fm'}">${info.festival}</span>`);
    if (info.lunarFestival) parts.push(`<span class="${info.lunarFestivalImportant ? 'f' : 'fm'}">${info.lunarFestival}</span>`);
    if (info.isTerm)        parts.push(`<span class="ft">${info.Term}</span>`);
    const sub = `<small>${parts.length ? parts.join(' · ') : info.IDayCn}</small>`;
    const schedule = showSchedule ? daySchedule(vY, vM + 1, d) : null;
    const status = scheduleLabels[schedule];
    const marker = status ? `<span class="cal-status ${schedule}" title="${status.label}"><span aria-hidden="true">${status.mark}</span><span class="sr-only">${status.label}</span></span>` : '';
    h += `<i data-d="${d}"${cls ? ` class="${cls.trim()}"` : ''}><span class="cal-date">${d}${marker}</span>${sub}</i>`;
  }
  body.innerHTML = h;
}

function pick(y, m, d) {
  sel = { y, m, d };
  body.querySelector('.sel')?.classList.remove('sel');
  body.querySelector(`[data-d="${d}"]`)?.classList.add('sel');
  const info = calendar.solar2lunar(y, m, d);
  if (info === -1) { detail.innerHTML = '<h3 class="panel-title">日期超出范围</h3>'; return; }
  const wx = info.WuXing || {};
  const wuXingStr = [wx.yearGan, wx.monthGan, wx.dayGan].filter(Boolean).join(' ');
  const status = hasStatutoryDates(y) ? scheduleLabels[daySchedule(y, m, d)] : null;
  detail.innerHTML =
    `<h3 class="panel-title">${info.date || `${info.cYear}-${info.cMonth}-${info.cDay}`} ${info.ncWeek}</h3>` +
    [
      ...(status ? [['放假调休', status.label]] : []),
      ['农历', `${info.IMonthCn}${info.IDayCn}`],
      ['干支', `${info.gzYear}年 ${info.gzMonth}月 ${info.gzDay}日`],
      ['五行', wuXingStr || '—'],
      ['生肖', info.AnimalByLiChun ? `${info.AnimalByLiChun}（立春）/ ${info.Animal}（年份）` : info.Animal],
      ['星座', info.astro],
      ['节气', info.isTerm ? info.Term : '—'],
      ['公历节日', info.festival || '—'],
      ['农历节日', info.lunarFestival || '—'],
    ].map(([l, v]) => `<div class="result-row"><span class="u-muted">${l}</span><span>${v}</span></div>`).join('');
}

on(body, 'click', e => {
  const c = e.target.closest('[data-d]');
  if (c) pick(vY, vM + 1, +c.dataset.d);
});

/* ======== 导航 ======== */

const nav = {
  py()    { vY--; },
  ny()    { vY++; },
  pm()    { vM--; if (vM < 0)  { vM = 11; vY--; } },
  nm()    { vM++; if (vM > 11) { vM = 0;  vY++; } },
  today() { vY = TODAY.y; vM = TODAY.m - 1; },
};
on(document, 'click', e => {
  const btn = e.target.closest('[data-nav]');
  if (!btn) return;
  nav[btn.dataset.nav]?.();
  render();
});

const DAYS31 = Array.from({ length: 31 }, (_, i) => ({ v: i + 1, t: i + 1 }));

function lunarDays(year, month) {
  const isLeap = month < 0;
  const m = Math.abs(month);
  const days = isLeap ? calendar.leapDays(year) : calendar.monthDays(year, m);
  return Array.from({ length: days }, (_, i) => ({ v: i + 1, t: i + 1 }));
}

function lunarMonths(year) {
  const leap = calendar.leapMonth(year);
  const list = [];
  for (let m = 1; m <= 12; m++) {
    list.push({ v: m, t: `${m}月` });
    if (m === leap) list.push({ v: -m, t: `闰${m}月` });
  }
  return list;
}

/* ======== 转换器 ======== */

const convOut = $('[data-conv-result]');
const lunar = calendar.solar2lunar(TODAY.y, TODAY.m, TODAY.d);

const s2lY = createPicker($('[data-pk="s2l-y"]'), { name: '公历年份', value: TODAY.y, label: v => `${v}年`, hasNav: true });
const s2lM = createPicker($('[data-pk="s2l-m"]'), { name: '公历月份', value: TODAY.m, label: v => `${v}月`, items: MONTHS });
const s2lD = createPicker($('[data-pk="s2l-d"]'), { name: '公历日期', value: TODAY.d, label: v => `${v}日`, items: DAYS31, cols: 7 });

// 农历选择器（月份根据年份动态生成，含闰月）
const l2sY = createPicker($('[data-pk="l2s-y"]'), {
  name: '农历年份', value: lunar.lYear, label: v => `${v}年`, hasNav: true,
  onChange: () => { l2sM.refresh?.(); l2sD.refresh?.(); },
});
const l2sM = createPicker($('[data-pk="l2s-m"]'), {
  name: '农历月份',
  value: lunar.lMonth,
  label: v => v < 0 ? `闰${-v}月` : `${v}月`,
  items: () => lunarMonths(l2sY.value),
  cols: 4,
  onChange: () => l2sD.refresh?.(),
});
const l2sD = createPicker($('[data-pk="l2s-d"]'), {
  name: '农历日期',
  value: lunar.lDay,
  label: v => `${v}日`,
  items: () => lunarDays(l2sY.value, l2sM.value),
  cols: 7,
});

const s2lPane = $('[data-pane-s2l]');
const l2sPane = $('[data-pane-l2s]');
$('[data-conv-tabs]').addEventListener('click', e => {
  const btn = e.target.closest('[data-tab]');
  if (!btn) return;
  $('[data-conv-tabs]').querySelectorAll('.tab-btn').forEach(b => b.classList.remove('is-active'));
  btn.classList.add('is-active');
  closePicker();
  s2lPane.hidden = btn.dataset.tab !== 's2l';
  l2sPane.hidden = btn.dataset.tab !== 'l2s';
  convOut.innerHTML = '';
});

on($('[data-action="s2l"]'), 'click', () => {
  const info = calendar.solar2lunar(s2lY.value, s2lM.value, s2lD.value);
  if (info === -1) { convOut.innerHTML = '<span style="color:var(--color-danger)">日期超出范围</span>'; return; }
  const wx2 = info.WuXing || {};
  convOut.innerHTML =
    `<div class="result-row"><span class="u-muted">农历</span><strong>${info.lYear}年 ${info.IMonthCn}${info.IDayCn}</strong></div>` +
    `<div class="result-row"><span class="u-muted">干支</span><span>${info.gzYear}年 ${info.gzMonth}月 ${info.gzDay}日</span></div>` +
    `<div class="result-row"><span class="u-muted">五行</span><span>${[wx2.yearGan, wx2.monthGan, wx2.dayGan].filter(Boolean).join(' ') || '—'}</span></div>` +
    `<div class="result-row"><span class="u-muted">生肖</span><span>${info.AnimalByLiChun || info.Animal}</span></div>` +
    (info.isTerm ? `<div class="result-row"><span class="u-muted">节气</span><span>${info.Term}</span></div>` : '') +
    (info.festival ? `<div class="result-row"><span class="u-muted">节日</span><span>${info.festival}</span></div>` : '');
});

on($('[data-action="l2s"]'), 'click', () => {
  const mv = l2sM.value;
  const isLeap = mv < 0;
  const info = calendar.lunar2solar(l2sY.value, Math.abs(mv), l2sD.value, isLeap);
  if (info === -1) { convOut.innerHTML = '<span style="color:var(--color-danger)">日期超出范围或不存在</span>'; return; }
  convOut.innerHTML =
    `<div class="result-row"><span class="u-muted">公历</span><strong>${info.cYear}-${info.cMonth}-${info.cDay}</strong></div>` +
    `<div class="result-row"><span class="u-muted">星期</span><span>${info.ncWeek}</span></div>` +
    `<div class="result-row"><span class="u-muted">星座</span><span>${info.astro}</span></div>` +
    (info.festival ? `<div class="result-row"><span class="u-muted">节日</span><span>${info.festival}</span></div>` : '') +
    (info.lunarFestival ? `<div class="result-row"><span class="u-muted">农历节日</span><span>${info.lunarFestival}</span></div>` : '');
});

render();
pick(TODAY.y, TODAY.m, TODAY.d);
