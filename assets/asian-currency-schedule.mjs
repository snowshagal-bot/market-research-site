import { shiftDays } from './asian-currency-model.mjs';

const eastern = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const utcDate = date => date.toISOString().slice(0, 10);
const weekday = date => new Date(date).getUTCDay();
export const weekStart = date => shiftDays(date, -((weekday(date) + 6) % 7));

// The Board's weekly table gives the previous Monday–Friday as columns,
// including explicit ND on holidays. A deferred release keeps that same week.
export function observationWeek(releaseDate) {
  const monday = weekStart(releaseDate);
  return Array.from({ length: 5 }, (_, index) => shiftDays(monday, index - 7));
}

function holidays(year) {
  const fixed = ['01-01', '06-19', '07-04', '11-11', '12-25'].filter(day => year >= 2021 || day !== '06-19');
  const observed = fixed.map(day => {
    const date = year + '-' + day;
    if (weekday(date) === 0) return shiftDays(date, 1);
    if (weekday(date) === 6) return shiftDays(date, -1);
    return date;
  });
  const nth = (month, day, n) => {
    const first = year + '-' + month + '-01';
    return shiftDays(first, (day + 7 - weekday(first)) % 7 + (n - 1) * 7);
  };
  const mayEnd = year + '-05-31';
  return [...observed, nth('01', 1, 3), nth('02', 1, 3), shiftDays(mayEnd, -(weekday(mayEnd) + 6) % 7),
    nth('09', 1, 1), nth('10', 1, 2), nth('11', 4, 4)];
}

function businessDay(date) {
  const year = Number(date.slice(0, 4));
  return weekday(date) % 6 !== 0 && ![...holidays(year), ...holidays(year + 1)].includes(date);
}

function onOrAfter(date) {
  while (!businessDay(date)) date = shiftDays(date, 1);
  return date;
}

function easternTime(date, hour, minute) {
  const guess = new Date(date + 'T' + String(hour + 5).padStart(2, '0') + ':' + String(minute).padStart(2, '0') + ':00Z');
  const localHour = Number(eastern.formatToParts(guess).find(part => part.type === 'hour').value);
  return new Date(+guess - (localHour - hour) * 3600000);
}

export function releaseSchedule(now = new Date()) {
  const [localDate] = eastern.format(now).split(',');
  const monday = weekStart(localDate);
  const date = onOrAfter(monday);
  const nextDay = onOrAfter(shiftDays(date, 1));
  const attempts = [easternTime(date, 16, 15), easternTime(date, 16, 45), easternTime(nextDay, 16, 15)];
  const previousDate = onOrAfter(shiftDays(monday, -7));
  const due = now >= attempts[0] ? date : previousDate;
  return { date, due, attempts: attempts.map(time => time.toISOString()), localDate };
}

export function scheduledOn(date) {
  return easternTime(date, 16, 15).toISOString();
}

export function attemptFor(now) {
  const { date, attempts } = releaseSchedule(now);
  const index = attempts.findIndex(time => +now >= Date.parse(time) && +now < Date.parse(time) + 15 * 60000);
  return index < 0 ? null : { id: date + '/' + (index + 1), date, time: attempts[index] };
}
