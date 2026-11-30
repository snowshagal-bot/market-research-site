import { createHash } from 'node:crypto';
import { common, shiftDays, validDate } from '../assets/asian-currency-model.mjs';
import { observationWeek } from '../assets/asian-currency-schedule.mjs';

const origin = 'https://www.federalreserve.gov/releases/h10/';
export const source = [
  { code: 'KRW', id: 'H10/H10/RXI_N.B.KO', name: 'South Korean Won', file: 'ko' },
  { code: 'JPY', id: 'H10/H10/RXI_N.B.JA', name: 'Japanese Yen', file: 'ja' },
  { code: 'TWD', id: 'H10/H10/RXI_N.B.TA', name: 'New Taiwan Dollar', file: 'ta' }
].map(item => ({ ...item, url: origin + 'hist/dat00_' + item.file + '.htm', unit: item.code + '/USD' }));

export const hash = content => createHash('sha256').update(content).digest('hex');
const months = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const plain = markup => markup.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim();

export function parseCountry(html, series) {
  const heading = plain(html.match(/<h5\b[^>]*class="tablehead"[^>]*>([\s\S]*?)<\/h5>/i)?.[1] ?? '');
  const unit = plain(html.match(/<span\b[^>]*class="tableunit"[^>]*>([\s\S]*?)<\/span>/i)?.[1] ?? '');
  if (heading !== 'Historical Rates for the ' + series.name
      || unit.toLowerCase() !== ('(Rates in ' + series.name + (series.code === 'TWD' ? 's' : '') + ' per U.S. dollar)').toLowerCase()) {
    throw new Error(series.code + ': unexpected H.10 series or quote unit');
  }
  const release = html.match(/Release Date:\s*[A-Za-z]+,\s*([A-Za-z]+\s+\d{1,2},\s+20\d{2})/i);
  const released = release && new Date(release[1] + ' 00:00:00 UTC');
  const table = html.match(/<table\b[^>]*class="pubtables"[^>]*>([\s\S]*?)<\/table>/i);
  if (!released || !Number.isFinite(+released) || !table || !/>Date<\//.test(table[1]) || !/>Rate<\//.test(table[1])) {
    throw new Error(series.code + ': missing H.10 release or table headers');
  }
  const date = released.toISOString().slice(0, 10);
  const rows = [];
  for (const row of table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cell => plain(cell[1]));
    if (cells[0] === 'Date' && cells[1] === 'Rate') continue;
    const observed = cells[0]?.match(/^(\d{1,2})-([A-Z]{3})-(\d{2})$/);
    if (cells.length !== 2 || !observed || !months.includes(observed[2])) throw new Error(series.code + ': malformed observation');
    const day = '20' + observed[3] + '-' + String(months.indexOf(observed[2]) + 1).padStart(2, '0')
      + '-' + observed[1].padStart(2, '0');
    const value = cells[1];
    if (!validDate(day) || day >= date || day <= (rows.at(-1)?.[0] ?? '')
        || (value !== 'ND' && (!/^\d{1,7}\.\d{1,8}$/.test(value) || Number(value) <= 0))) {
      throw new Error(series.code + ': invalid, duplicate, or unordered observation ' + day);
    }
    rows.push([day, value === 'ND' ? null : value]);
  }
  if (rows[0]?.[0] !== '2000-01-03' || rows.length < 6500 || rows.at(-1)[0] < shiftDays(date, -10)) {
    throw new Error(series.code + ': truncated H.10 history');
  }
  return { date, rows };
}

export function combine(series, now, scheduledOn) {
  const officialDate = series[0]?.date;
  if (series.length !== source.length || series.some(item => item.date !== officialDate)) {
    throw new Error('H.10 releases differ across the three country tables');
  }
  if (+now < Date.parse(scheduledOn(officialDate))) throw new Error('H.10 release is ahead of its scheduled publication time');
  const maps = series.map(item => new Map(item.rows));
  const dates = [...new Set(maps.flatMap(map => [...map.keys()]))].sort();
  const expected = observationWeek(officialDate);
  if (dates.at(-1) > expected.at(-1)) throw new Error('H.10 rows extend past the official observation week');
  for (const [index, map] of maps.entries()) {
    for (const day of expected) {
      if (!map.has(day)) throw new Error('Incomplete H.10 release ' + officialDate + ': ' + source[index].code + ' has no row for ' + day);
    }
  }
  const allDates = new Set(dates);
  for (let day = dates[0]; day < dates.at(-1); day = shiftDays(day, 1)) {
    if (new Date(day).getUTCDay() % 6 !== 0 && !allDates.has(day)) {
      throw new Error('H.10 dropped a weekday across all three histories: ' + day);
    }
  }
  const rows = dates.map(date => [date, ...maps.map(map => map.has(date) ? map.get(date) : 0)]);
  const valid = rows.filter(common);
  if (valid.length < 6000) throw new Error('H.10 common history is incomplete');
  return { officialDate, rows, first: valid[0][0], last: valid.at(-1)[0] };
}

export async function fetchSource() {
  return Promise.all(source.map(async series => {
    const response = await fetch(series.url, { signal: AbortSignal.timeout(25000), redirect: 'error',
      headers: { 'user-agent': 'Snowshagal H.10 Research Collector/1.0 (+https://snowshagal.com)', 'cache-control': 'no-cache' } });
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) {
      throw new Error(series.code + ': H.10 HTTP ' + response.status);
    }
    const raw = Buffer.from(await response.arrayBuffer());
    return { ...parseCountry(raw.toString('utf8'), series), rawHash: hash(raw) };
  }));
}
