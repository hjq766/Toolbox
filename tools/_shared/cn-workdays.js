// 国务院办公厅公布的年度放假区间（含首尾）与补班日期。
const calendars = {
  2025: {
    source: 'https://www1.xinhuanet.com/government/20241113/92cc52eea112422aa770476becd3fe1c/c.html',
    holidays: [
      ['01-01'], ['01-28', '02-04'], ['04-04', '04-06'],
      ['05-01', '05-05'], ['05-31', '06-02'], ['10-01', '10-08'],
    ],
    makeUp: ['01-26', '02-08', '04-27', '09-28', '10-11'],
  },
  2026: {
    source: 'https://www.beijing.gov.cn/fuwu/bmfw/sy/jrts/202511/t20251104_4258838.html',
    holidays: [
      ['01-01', '01-03'], ['02-15', '02-23'], ['04-04', '04-06'],
      ['05-01', '05-05'], ['06-19', '06-21'], ['09-25', '09-27'], ['10-01', '10-07'],
    ],
    makeUp: ['01-04', '02-14', '02-28', '05-09', '09-20', '10-10'],
  },
  2027: {
    source: 'https://www.gov.cn/zhengce/content/202611/content_7085101.htm',
    holidays: [
      ['01-01', '01-03'], ['02-05', '02-13'], ['04-03', '04-05'],
      ['05-01', '05-05'], ['06-09'], ['09-15'], ['10-01', '10-07'],
    ],
    // 国务院令第795号规定的法定日期，假期内其余休息日由年度通知确定。
    statutory: [
      ['01-01'], ['02-05', '02-08'], ['04-05'], ['05-01', '05-02'],
      ['06-09'], ['09-15'], ['10-01', '10-03'],
    ],
    makeUp: ['01-31', '02-14', '05-08', '09-26', '10-09'],
  },
};

export const latestHolidayYear = Math.max(...Object.keys(calendars).map(Number));

export function holidaySource(year) {
  return calendars[year]?.source;
}

export function hasStatutoryDates(year) {
  return Boolean(calendars[year]?.statutory);
}

function includesDate(ranges, monthDay) {
  return ranges?.some(([first, last = first]) => monthDay >= first && monthDay <= last);
}

export function daySchedule(year, month, day) {
  const calendar = calendars[year];
  if (!calendar) return null;
  const monthDay = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (includesDate(calendar.statutory, monthDay)) return 'statutory';
  if (includesDate(calendar.holidays, monthDay)) return 'rest';
  if (calendar.makeUp.includes(monthDay)) return 'work';
  return null;
}

// 用 UTC 日期表示自然日，日期递增不受浏览器时区或夏令时影响。
// 放假日期优先休息，补班日期优先上班，其余日期按每周排班判断。
export function countScheduledDays(start, end, weekdays) {
  let days = 0;
  let covered = true;
  for (const date = new Date(start); date < end; date.setUTCDate(date.getUTCDate() + 1)) {
    const year = date.getUTCFullYear();
    if (!calendars[year]) covered = false;
    const status = daySchedule(year, date.getUTCMonth() + 1, date.getUTCDate());
    if (status === 'statutory' || status === 'rest') continue;
    if (status === 'work' || weekdays.has(date.getUTCDay())) days++;
  }
  return { days, covered };
}
