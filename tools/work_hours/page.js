import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { showToast } from '../../public/scripts/components/toast.js';
import { $, $$, delegate, on, choiceValue } from '../../public/scripts/utils/dom.js?v=20261122-choice-inputs';
import { countScheduledDays, holidaySource, latestHolidayYear } from '../_shared/cn-workdays.js?v=20261108-notice';
import { createPicker, MONTHS } from '../_shared/picker.js?v=20261205-modal-unified';

mountToolHeader();

const root = $('[data-work-hours]');
const fields = Object.fromEntries($$('[data-input]', root).map(el => [el.dataset.input, el]));
const outputs = Object.fromEntries($$('[data-output]', root).map(el => [el.dataset.output, el]));
const dayMinutes = 24 * 60;
const storageKey = 'jqnest-work-hours-rule-v1';
const rosterKey = 'jqnest-work-hours-roster-v1';
const workweek = [1, 2, 3, 4, 5];
const weekdayOptions = $$('[data-weekday]', root);
const calendarLink = $('[data-calendar-source]', root);
const paySource = $('[data-pay-source]', root);
const autoEndButton = $('[data-action="auto-end"]', root);
const today = chinaToday();
const yuan = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });
const empty = '—';
const clockFields = new Set(['start', 'end', 'fixed', 'taxi']);
const ruleFields = ['mode', 'span', 'fixed', 'fixedNext', 'rate', 'rounding', 'cap', 'taxi', 'taxiComparison', 'taxiNext'];
// 两个选项改用复选框，保存格式继续兼容旧规则。
const ruleCheckboxValues = {
  rounding: ['hour', 'minute'],
  taxiComparison: ['after', 'inclusive'],
};

const shifts = {
  day: { start: '09:00' },
  early: { start: '09:30' },
  late: { start: '10:00' },
  night: { start: '22:00', end: '06:00' },
};

const flexExample = {
  start: '09:45', rest: 90,
  mode: 'rolling', span: 9.5, fixed: '19:00', fixedNext: false,
  rate: 20, rounding: 'hour', cap: 2, taxi: '22:00', taxiComparison: 'after', taxiNext: false,
};

let autoEnd = true;

function mountMonthPickers() {
  const currentYear = today.getUTCFullYear();
  const currentMonth = today.getUTCMonth() + 1;
  const setMonth = () => {
    fields.month.value = year.value + '-' + String(month.value).padStart(2, '0');
    update();
  };
  const year = createPicker($('[data-pick-year]', root), {
    name: '排班年份', value: currentYear, label: value => value + '年', hasNav: true, max: 2099, onChange: setMonth,
  });
  const month = createPicker($('[data-pick-month]', root), {
    name: '排班月份', value: currentMonth, label: value => value + '月', items: MONTHS, onChange: setMonth,
  });
  on($('[data-action="current-month"]', root), 'click', () => {
    if (year.value !== currentYear) year.value = currentYear;
    if (month.value !== currentMonth) month.value = currentMonth;
  });
  fields.month.hidden = true;
  $('[data-month-pickers]', root).hidden = false;
}

function show(name, value = empty) {
  if (outputs[name].textContent !== value) outputs[name].textContent = value;
}

function showError(name, value = '') {
  show(name, value);
  outputs[name].hidden = !value;
}

function showResult(name, value) {
  show(name, value ?? empty);
  outputs[name].closest('.result-row').hidden = value == null;
}

function number(name) {
  const input = fields[name];
  if (!input.value || !input.validity.valid) return null;
  return input.valueAsNumber;
}

function hours(name) {
  const value = number(name);
  return value === null ? null : Math.round(value * 60);
}

function clock(name) {
  const value = fields[name].value.trim()
    .replace('：', ':')
    .replace(/^(\d{1,2})$/, '$1:00')
    .replace(/^(\d{2})(\d{2})$/, '$1:$2');
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function duration(minutes) {
  if (minutes === null) return empty;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} 分钟`;
  return m ? `${h} 小时 ${m} 分钟` : `${h} 小时`;
}

function clockText(minutes) {
  const hh = String(Math.floor(minutes / 60) % 24).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return hh + ':' + mm;
}

function normalizedClock(name) {
  const minutes = clock(name);
  return minutes === null ? null : clockText(minutes);
}

function formatClock(minutes) {
  const day = Math.floor(minutes / dayMinutes);
  const prefix = ['', '次日 ', '后天 '][day] ?? `+${day} 天 `;
  return prefix + clockText(minutes);
}

function readRule() {
  const mode = choiceValue(fields.mode);
  const span = hours('span');
  const fixed = clock('fixed');
  const rate = number('rate');
  const taxi = clock('taxi');
  const validCap = fields.cap.validity.valid;
  let error = '';
  if (mode === 'rolling' && span === null) error = '请填写正常上班到下班有几小时。';
  else if (mode === 'fixed' && fixed === null) error = '请输入有效的加班起算时间，例如 18:00。';
  else if (taxi === null && fields.taxi.value.trim()) error = '请输入有效的打车报销时间，例如 22:00。';
  else if (!fields.rate.validity.valid) error = '请填写有效的每小时补贴金额。';
  else if (rate !== null && !validCap) error = '请填写有效的补贴小时数，或留空。';
  return {
    mode,
    span,
    fixed,
    fixedNext: fields.fixedNext.checked,
    rate: validCap ? rate : null,
    cap: hours('cap'),
    wholeHours: !fields.rounding.checked,
    taxi: taxi === null ? null : taxi + (fields.taxiNext.checked ? dayMinutes : 0),
    taxiInclusive: fields.taxiComparison.checked,
    error,
  };
}

function getShift(start, end, rest) {
  if (start === null || end === null) return { error: '' };
  if (rest === null) return { error: '请输入有效的休息分钟数。' };
  const gross = end - start;
  if (rest > gross) return { error: '休息时长不能超过在岗时长。' };
  return { gross, net: gross - rest };
}

function getRegularEnd(start, rest, standard, rule) {
  if (start === null) return null;
  if (rule.mode === 'fixed') return rule.fixed === null ? null : rule.fixed + (rule.fixedNext ? dayMinutes : 0);
  if (rule.mode === 'rolling') return rule.span === null ? null : start + rule.span;
  return rest === null || standard === null ? null : start + rest + standard;
}

function companyResult(start, end, shift, rule, regularEnd) {
  const overtimeStart = regularEnd === null ? null : Math.max(start, regularEnd);
  const overtime = shift.net === undefined || overtimeStart === null ? null : Math.max(0, end - overtimeStart);
  const paidMinutes = minutes => rule.wholeHours ? Math.floor(minutes / 60) * 60 : minutes;
  const paid = overtime === null || rule.rate === null ? null : paidMinutes(Math.min(overtime, rule.cap ?? overtime));
  const subsidy = paid === null ? null : paid / 60 * rule.rate;
  const cap = rule.cap === null ? null : paidMinutes(rule.cap);
  const firstUnit = rule.wholeHours ? 60 : 1;
  const canPay = overtimeStart !== null && rule.rate > 0 && (cap === null || cap >= firstUnit);
  const firstPay = canPay ? overtimeStart + firstUnit : null;
  const fullPay = canPay && cap !== null ? overtimeStart + cap : null;
  const taxiReached = end === null || rule.taxi === null ? null
    : end > rule.taxi || (rule.taxiInclusive && end === rule.taxi);
  return { overtime, subsidy, firstPay, fullPay, taxiReached };
}

function renderCompany(rule, result) {
  $('[data-fixed]', root).hidden = rule.mode !== 'fixed';
  $('[data-rolling]', root).hidden = rule.mode !== 'rolling';
  $('[data-subsidy-options]', root).hidden = !fields.rate.value;
  $('[data-taxi-options]', root).hidden = rule.taxi === null;
  $('[data-save-controls]', root).hidden = rule.mode === 'standard' && !fields.rate.value && rule.taxi === null;
  showError('rule-error', rule.error);

  const hasSubsidy = result.subsidy !== null;
  $('[data-subsidy-total]', root).hidden = !hasSubsidy;
  show('subsidy-label', autoEnd ? '预计加班补贴' : '这次加班补贴');
  show('subsidy', hasSubsidy ? yuan.format(result.subsidy) : empty);
  showResult('first-pay', result.firstPay === null ? null : formatClock(result.firstPay));
  showResult('full-pay', result.fullPay === null ? null : formatClock(result.fullPay));

  let taxiText = null;
  if (rule.taxi !== null) {
    const time = formatClock(rule.taxi);
    const threshold = rule.taxiInclusive ? time + ' 起' : '晚于 ' + time;
    taxiText = threshold;
    if (result.taxiReached !== null) {
      const status = result.taxiReached ? '已达到' : '未达到';
      taxiText = (autoEnd ? '预计' + status : status) + '（' + threshold + '）';
    }
  }
  showResult('taxi-result', taxiText);
  const hasResults = hasSubsidy || result.firstPay !== null || result.fullPay !== null || taxiText !== null;
  $('[data-company-results]', root).hidden = !hasResults;
  $('[data-company-empty]', root).hidden = hasResults;
}

function chinaToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const { year, month, day } = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return new Date(Date.UTC(+year, +month - 1, +day));
}

function renderSchedule(net, overtime) {
  const custom = choiceValue(fields.roster) === 'custom';
  $('[data-roster-days]', root).hidden = !custom;
  const weekdays = new Set(custom
    ? weekdayOptions.filter(input => input.checked).map(input => Number(input.dataset.weekday))
    : choiceValue(fields.roster) === 'six' ? [...workweek, 6] : workweek);

  const weekStart = new Date(today);
  weekStart.setUTCDate(weekStart.getUTCDate() - (weekStart.getUTCDay() + 6) % 7);
  const weekEnd = new Date(weekStart);
  weekEnd.setUTCDate(weekEnd.getUTCDate() + 7);
  const week = weekdays.size ? countScheduledDays(weekStart, weekEnd, weekdays) : null;

  const validMonth = /^(19\d{2}|20\d{2})-(0[1-9]|1[0-2])$/.test(fields.month.value);
  const [year, month] = fields.month.value.split('-').map(Number);
  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const monthEnd = new Date(Date.UTC(year, month, 1));
  const selectedMonth = validMonth && weekdays.size ? countScheduledDays(monthStart, monthEnd, weekdays) : null;

  const notes = [];
  if (!weekdays.size) notes.push('请至少选择一天上班日。');
  if (!validMonth) notes.push('请选择有效月份。');
  if (selectedMonth && !selectedMonth.covered) notes.push('所选年份未收录放假调休，按每周排班估算。');
  if (week && !week.covered) notes.push('本周有日期缺少放假调休数据，按每周排班估算。');
  showError('calendar-note', notes.join(' '));

  for (const [period, result] of [['week', week], ['month', selectedMonth]]) {
    const days = result?.days ?? null;
    show(period + '-days', days === null ? empty : days + ' 天');
    show(period + '-net', duration(net === null || days === null ? null : net * days));
    showResult(period + '-overtime', overtime > 0 && days !== null ? duration(overtime * days) : null);
  }
  return selectedMonth;
}

function renderPay({ overtime, subsidy }, standard, selectedMonth) {
  const basis = choiceValue(fields.payBasis);
  const isStandard = basis === 'standard';
  const isCustom = basis === 'custom';
  $('[data-custom-pay-days]', root).hidden = !isCustom;
  paySource.hidden = !isStandard;
  let days = 21.75;
  let note = '按 21.75 天、每天 8 小时折算。';
  if (basis === 'month') {
    days = selectedMonth?.days ?? null;
    if (!days) note = '请在工时区选择有工作日的月份和排班。';
    else if (selectedMonth.covered) note = `按所选月应上班的 ${days} 天估算。`;
    else note = `未收录调休数据，按排班推算的 ${days} 天估算。`;
  } else if (isCustom) {
    days = number('payDays');
    note = days === null ? '填写公司使用的计薪天数。' : `按填写的 ${days} 天估算。`;
  }
  show('pay-note', note);
  const salary = number('salary');
  const daily = salary === null || !days ? null : salary / days;
  const paidDayMinutes = isStandard ? 8 * 60 : standard;
  const hourly = daily === null || paidDayMinutes === null ? null : daily * 60 / paidDayMinutes;
  $('[data-salary-results]', root).hidden = daily === null;
  show('daily-pay', daily === null ? empty : yuan.format(daily));
  show('hourly-pay', hourly === null ? empty : yuan.format(hourly));
  showResult('overtime-pay', subsidy === null ? null : yuan.format(subsidy));
  showResult('total-pay', daily === null || overtime === null ? null : yuan.format(daily + (subsidy ?? 0)));
}

function update() {
  const start = clock('start');
  const standard = hours('standard');
  const rest = number('rest');
  const rule = readRule();
  const regularEnd = getRegularEnd(start, rest, standard, rule);
  const invalidForecast = regularEnd !== null && regularEnd < start;
  const forecast = invalidForecast ? null : regularEnd;
  if (autoEnd) fields.end.value = forecast === null ? '' : clockText(forecast);
  const endClock = clock('end');
  const overnight = start !== null && endClock !== null && endClock < start;
  const end = autoEnd ? forecast : overnight ? endClock + dayMinutes : endClock;
  const shift = getShift(start, end, rest);
  const net = shift.net ?? null;

  const result = companyResult(start, start === null ? null : end, shift, rule, regularEnd);
  const overtime = result.overtime;

  autoEndButton.hidden = autoEnd;
  show('end-label', autoEnd ? '预计下班' : '下班时间');
  show('net-label', autoEnd ? '预计工作时间' : '实际工作时间');
  let timeNote = overnight ? `下班按 ${formatClock(end)} 计算。` : '下班时间早于上班时，按次日计算。';
  if (autoEnd) {
    timeNote = forecast === null ? '填入上班时间和班次设置，即可预计下班时间。'
      : `预计 ${formatClock(forecast)} 下班。打卡后可直接修改。`;
  }
  show('overnight', timeNote);
  show('gross', duration(shift.gross ?? null));
  show('net', duration(net));
  show('overtime', duration(overtime));
  show('basis', rule.mode === 'standard' ? '实际工作时间超出标准的部分算加班。' : '从所设的加班开始时间算到下班打卡。');
  const missingTime = start === null || end === null ? '填写上下班时间后显示当班工时。' : '';
  const forecastError = autoEnd && invalidForecast ? '预计下班早于上班，请检查固定时间是否在次日。' : '';
  const invalidClock = (start === null && fields.start.value.trim()) || (endClock === null && fields.end.value.trim());
  const shiftError = shift.error || forecastError || (invalidClock ? '请输入有效的上下班时间，例如 09:30。' : '')
    || (standard === null ? '请输入有效的标准净工时。' : '');
  outputs['shift-error'].classList.toggle('field-error', Boolean(shiftError));
  outputs['shift-error'].classList.toggle('field-hint', !shiftError);
  showError('shift-error', shiftError || missingTime);
  renderCompany(rule, result);
  const selectedMonth = renderSchedule(net, overtime);
  renderPay(result, standard, selectedMonth);
}

function fill(values) {
  for (const [name, value] of Object.entries(values)) {
    const field = fields[name];
    const checkboxValues = ruleCheckboxValues[name];
    if (checkboxValues) field.checked = value === checkboxValues[1];
    else if (field.type === 'checkbox') field.checked = Boolean(value);
    else if (field.tagName === 'FIELDSET') choiceValue(field, value);
    else field.value = value;
  }
  update();
}

function getSavedRule() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return saved && ruleFields.every(name => Object.hasOwn(saved, name)) ? saved : null;
  } catch {
    return null;
  }
}

function saveRule() {
  if (readRule().error) {
    showToast('请先修正公司规则中的输入', { type: 'warn' });
    return;
  }
  const data = Object.fromEntries(ruleFields.map(name => {
    const field = fields[name];
    if (clockFields.has(name)) return [name, normalizedClock(name) ?? ''];
    const checkboxValues = ruleCheckboxValues[name];
    if (checkboxValues) return [name, checkboxValues[field.checked ? 1 : 0]];
    return [name, field.type === 'checkbox' ? field.checked : field.tagName === 'FIELDSET' ? choiceValue(field) : field.value];
  }));
  try {
    localStorage.setItem(storageKey, JSON.stringify(data));
    $('[data-action="load"]', root).hidden = false;
    showToast('已保存公司规则');
  } catch {
    showToast('当前浏览器无法保存规则', { type: 'error' });
  }
}

function loadRoster() {
  try {
    const saved = JSON.parse(localStorage.getItem(rosterKey));
    if (!['five', 'six', 'custom'].includes(saved?.mode) || !Array.isArray(saved?.days)) return;
    choiceValue(fields.roster, saved.mode);
    for (const input of weekdayOptions) input.checked = saved.days.includes(input.dataset.weekday);
  } catch {
    // 无法读取时使用页面的双休排班。
  }
}

function saveRoster() {
  const days = weekdayOptions.filter(input => input.checked).map(input => input.dataset.weekday);
  try {
    localStorage.setItem(rosterKey, JSON.stringify({ mode: choiceValue(fields.roster), days }));
  } catch {
    // 浏览器禁用存储时仍可计算当前排班。
  }
}

on(root, 'input', event => {
  if (!event.target.matches('[data-input], [data-weekday]')) return;
  if (event.target === fields.end) autoEnd = false;
  update();
});
on(root, 'focusout', event => {
  const name = event.target.dataset.input;
  if (!clockFields.has(name)) return;
  const formatted = normalizedClock(name);
  if (formatted !== null) event.target.value = formatted;
});
on(root, 'change', event => {
  const group = event.target.closest('[data-input]');
  if (group?.tagName === 'FIELDSET') update();
  if (group === fields.roster || event.target.matches('[data-weekday]')) saveRoster();
});
delegate(root, 'click', '[data-shift]', (_, button) => {
  const shift = shifts[button.dataset.shift];
  autoEnd = !Object.hasOwn(shift, 'end');
  fill(shift);
});
on(autoEndButton, 'click', () => {
  autoEnd = true;
  update();
  fields.end.focus();
});
on($('[data-action="example"]', root), 'click', () => {
  autoEnd = true;
  fill(flexExample);
});
on($('[data-action="save"]', root), 'click', saveRule);
on($('[data-action="load"]', root), 'click', () => {
  const rule = getSavedRule();
  if (rule) fill(Object.fromEntries(ruleFields.map(name => [name, rule[name]])));
});

$('[data-action="load"]', root).hidden = !getSavedRule();
calendarLink.href = holidaySource(latestHolidayYear);
calendarLink.textContent = `查看 ${latestHolidayYear} 年放假调休通知`;
calendarLink.hidden = false;
fields.month.value = today.toISOString().slice(0, 7);
mountMonthPickers();
loadRoster();
update();
