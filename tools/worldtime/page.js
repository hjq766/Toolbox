import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $ } from '../../public/scripts/utils/dom.js';

mountToolHeader();

const cities = window.GEO_WORLD?.clocks || [];
const gridEl  = $('[data-grid]');
const bjTime  = $('[data-bj-time]');
const bjDate  = $('[data-bj-date]');

const clockFormat = tz => new Intl.DateTimeFormat('zh-CN', {
  timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset',
});
const beijing = clockFormat('Asia/Shanghai');

function updateClock(format, now, time, date, offset) {
  const values = Object.fromEntries(format.formatToParts(now).map(part => [part.type, part.value]));
  time.textContent = `${values.hour}:${values.minute}:${values.second}`;
  date.textContent = `${values.year}年${values.month}月${values.day}日`;
  if (offset) offset.textContent = values.timeZoneName.replace('GMT', 'UTC');
}

/* ---------- render ---------- */
gridEl.innerHTML = cities.map(c => `
  <div class="card wt-card" title="${c.label}">
    <div class="card-body">
      <div class="u-row u-gap-2 u-mb-2" style="justify-content:center">
        <span class="fi fi-${c.iso2}"></span>
        <span style="font-size:var(--text-sm);font-weight:600">${c.name}</span>
        <span class="u-muted" style="font-size:var(--text-xs)">${c.nameEn}</span>
      </div>
      <div class="wt-card-time" data-t>--:--:--</div>
      <div class="u-muted" style="font-size:var(--text-xs)" data-d>----年--月--日</div>
      <div class="u-muted" style="font-size:var(--text-xs);margin-top:var(--space-1)" data-offset></div>
    </div>
  </div>`).join('');

const clocks = cities.map((c, index) => {
  const card = gridEl.children[index];
  return { format: clockFormat(c.tz), time: card.querySelector('[data-t]'), date: card.querySelector('[data-d]'), offset: card.querySelector('[data-offset]') };
});
function tick() {
  const now = new Date();
  updateClock(beijing, now, bjTime, bjDate);
  for (const c of clocks) updateClock(c.format, now, c.time, c.date, c.offset);
}

tick();
setInterval(tick, 1000);
