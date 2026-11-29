export const EXAMPLE = Object.freeze({ r: '12', s0: '1300', s1: '1400', a: '1250', b: '1500' });
const keys = Object.keys(EXAMPLE);

// Inputs use hundredths of a percentage point or hundredths of a won.
export function validateAssumptions(inputs) {
  const values = {};
  const errors = {};
  for (const key of keys) {
    const raw = (inputs[key] ?? '').trim();
    if (!raw && (key === 'a' || key === 'b')) continue;
    if (raw.length > 24 || !/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw)) {
      errors[key] = raw ? 'format' : 'required';
      continue;
    }
    const [whole, decimals = ''] = raw.replace(/^[+-]|,/g, '').split('.');
    const magnitude = BigInt(whole) * 100n + BigInt(decimals.padEnd(2, '0'));
    const value = raw.startsWith('-') ? -magnitude : magnitude;
    const [min, max] = key === 'r' ? [-10000n, 1000000n] : [1n, 100000000n];
    if (value < min || value > max) errors[key] = 'range';
    else values[key] = value;
  }
  return { values, errors };
}

const ratio = (numerator, denominator) => ({ numerator, denominator });

export function calculateReturn({ r, s0, s1, a, b }) {
  const assetFactor = 10000n + r;
  const investedKrw = s0; // USD 100 × (s0 / 100) KRW
  const endKrw = ratio(investedKrw * assetFactor, 10000n);
  const scenario = (key, rate) => {
    const endUsd = ratio(s0 * assetFactor, 100n * rate);
    const usdReturn = ratio(s0 * assetFactor - 10000n * rate, 10000n * rate);
    return {
      key, rate: ratio(rate, 100n), endUsd, usdReturn,
      fxImpact: ratio(assetFactor * (s0 - rate), 10000n * rate)
    };
  };
  const base = scenario('s1', s1);
  return {
    base, krwReturn: ratio(r, 10000n),
    quoteChange: ratio(s1 - s0, s0),
    currencyReturn: ratio(s0 - s1, s1),
    breakEven: assetFactor ? ratio(s0 * assetFactor, 1000000n) : null,
    investedKrw: ratio(investedKrw, 1n), endKrw,
    scenarios: [a === undefined ? null : scenario('a', a), base, b === undefined ? null : scenario('b', b)].filter(Boolean)
  };
}

// Round the magnitude half-up once, at the display boundary.
export function displayHundredths({ numerator, denominator }, multiplier = 1n) {
  const negative = numerator < 0n;
  const magnitude = (negative ? -numerator : numerator) * multiplier * 100n;
  const rounded = (magnitude * 2n + denominator) / (denominator * 2n);
  return negative ? -rounded : rounded;
}

function decimalString(hundredths) {
  const magnitude = hundredths < 0n ? -hundredths : hundredths;
  const decimals = String(magnitude % 100n).padStart(2, '0').replace(/0+$/, '');
  return (hundredths < 0n ? '-' : '') + String(magnitude / 100n) + (decimals ? '.' + decimals : '');
}

export function assumptionFragment(values) {
  const fields = keys.filter(key => values[key] !== undefined);
  return '#v=1' + fields.map(key => '&' + key + '=' + decimalString(values[key])).join('');
}

export function readAssumptionFragment(hash) {
  const raw = hash.slice(1);
  // Unrelated anchors belong to the browser.
  if (!/(?:^|&)(?:v|r|s0|s1|a|b)=/.test(raw)) return { state: 'anchor' };
  if (raw.length > 256) return { state: 'invalid' };
  const inputs = Object.create(null);
  for (const entry of raw.split('&')) {
    const [key, value, extra] = entry.split('=');
    if (extra !== undefined || (key !== 'v' && !keys.includes(key)) || Object.hasOwn(inputs, key)
      || !/^-?\d+(?:\.\d{1,2})?$/.test(value ?? '')) return { state: 'invalid' };
    inputs[key] = value;
  }
  if (inputs.v !== '1') return { state: 'invalid' };
  const { errors } = validateAssumptions(inputs);
  return Object.keys(errors).length ? { state: 'invalid' } : { state: 'valid', inputs };
}
