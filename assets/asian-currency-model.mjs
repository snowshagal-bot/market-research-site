export const currencies = ['KRW', 'JPY', 'TWD'];
export const method = '1';
export const datasetRoot = '/data/asian-currency-comparison/';
export const contentId = /^[a-f0-9]{64}$/;
export const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function validDate(date) {
  return typeof date === 'string' && datePattern.test(date)
    && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
}

export function shiftDays(date, days) {
  const value = new Date(date);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function shiftMonths(date, months) {
  const [year, month, day] = date.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, last))).toISOString().slice(0, 10);
}

export function common(row) {
  return row.slice(1).every(value => typeof value === 'string');
}

export function selectDates(rows, period, end) {
  const dates = rows.filter(common).map(row => row[0]);
  if (period === 'all') return [dates[0], end];
  if (period === 'week') return [dates.findLast(date => date <= shiftDays(end, -7)) ?? dates[0], end];
  const target = shiftMonths(end, -({ month: 1, quarter: 3, year: 12 }[period]));
  return [dates.find(date => date >= target), end];
}

function exactQuote(value) {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(8, '0'));
}

function halfUp(numerator, denominator) {
  const magnitude = numerator < 0n ? -numerator : numerator;
  const rounded = Number((2n * magnitude + denominator) / (2n * denominator));
  return numerator < 0n && rounded !== 0 ? -rounded : rounded;
}

export function compare(rows, from, to) {
  if (!validDate(from) || !validDate(to) || from > to) return null;
  const start = rows.find(row => row[0] === from && common(row));
  const end = rows.find(row => row[0] === to && common(row));
  if (!start || !end) return null;
  const base = start.slice(1).map(exactQuote);
  const denominator = end.slice(1).map(exactQuote);
  const delta = base.map((value, index) => (value - denominator[index]) * 10000n);
  const returns = delta.map((value, index) => halfUp(value, denominator[index]));
  const gaps = [1, 2].map(index => halfUp(delta[0] * denominator[index] - delta[index] * denominator[0],
    denominator[0] * denominator[index]));
  const timeline = rows.filter(row => row[0] >= from && row[0] <= to).map(row => ({
    date: row[0], quotes: row.slice(1),
    levels: common(row) ? row.slice(1).map((quote, index) => 100 * Number(start[index + 1]) / Number(quote)) : null
  }));
  return { from, to, returns, gaps, start, end, timeline };
}

export function signed(value) {
  return (value < 0 ? '−' : value > 0 ? '+' : '') + (Math.abs(value) / 100).toFixed(2);
}

export function readLink(hash) {
  const fields = new URLSearchParams(hash.replace(/^#/, ''));
  if (!fields.size) return null;
  const allowed = new Set(['m', 'from', 'to', 'data']);
  if ([...fields.keys()].some(key => !allowed.has(key) || fields.getAll(key).length !== 1)) return false;
  const from = fields.get('from'), to = fields.get('to'), data = fields.get('data');
  if (fields.get('m') !== method || !validDate(from) || !validDate(to) || from > to
    || (data !== null && !contentId.test(data))) return false;
  return { from, to, data };
}

export function linkHash(from, to, data) {
  return '#' + new URLSearchParams({ m: method, from, to, ...(data ? { data } : {}) });
}

export function narrative(result, lang) {
  const [won] = result.returns;
  const [yen, taiwan] = result.gaps;
  if (lang === 'ko') {
    const movement = won > 0 ? '원화의 달러 가치가 올랐습니다.' : won < 0 ? '원화의 달러 가치가 내렸습니다.'
      : '소수점 둘째 자리에서 원화의 달러 가치 변화는 0.00%입니다.';
    const peer = (gap, name) => gap > 0 ? name + '보다 성과가 높았습니다.' : gap < 0 ? name + '보다 성과가 낮았습니다.'
      : name + '와의 성과 차이는 반올림하면 0.00%p입니다.';
    return [movement, peer(yen, '엔화'), peer(taiwan, '대만달러')].join(' ');
  }
  const movement = won > 0 ? 'The won strengthened against the US dollar.' : won < 0 ? 'The won weakened against the US dollar.'
    : 'The won’s change against the US dollar rounds to 0.00%.';
  const peer = (gap, name) => gap > 0 ? 'It outperformed the ' + name + '.' : gap < 0 ? 'It underperformed the ' + name + '.'
    : 'Its gap versus the ' + name + ' rounds to 0.00 pp.';
  return [movement, peer(yen, 'Japanese yen'), peer(taiwan, 'Taiwan dollar')].join(' ');
}
