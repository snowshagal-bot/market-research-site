import { currencies } from './asian-currency-model.mjs';

const dashes = [[], [8, 4], [2, 4]];
const dateTime = date => Date.parse(date + 'T00:00:00Z');

export function comparisonChart(canvas, slider, reading, text) {
  let timeline = [], selected = 0;
  let plot;
  function redraw() {
    if (!timeline.length || !canvas.clientWidth) return;
    const width = canvas.clientWidth, height = canvas.clientHeight, scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    const css = getComputedStyle(canvas);
    const colors = ['--won-line', '--yen-line', '--twd-line'].map(name => css.getPropertyValue(name));
    const rule = css.getPropertyValue('--ed-rule'), ink = css.getPropertyValue('--ed-muted');
    const left = 43, right = width - 14, top = 14, bottom = height - 30;
    const all = timeline.flatMap(row => row.levels ?? []);
    const min = Math.min(...all), max = Math.max(...all);
    const pad = Math.max((max - min) * .08, .15);
    const from = dateTime(timeline[0].date), until = dateTime(timeline.at(-1).date);
    const y = value => bottom - (value - min + pad) * (bottom - top) / (max - min + 2 * pad);
    const x = time => from === until ? (right + left) / 2 : left + (right - left) * (time - from) / (until - from);
    plot = { left, right, from, until };
    ctx.font = '12px system-ui';
    ctx.fillStyle = ink;
    ctx.strokeStyle = rule;
    ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const level = min - pad + (max - min + 2 * pad) * i / 4;
      ctx.beginPath();
      ctx.moveTo(left, y(level));
      ctx.lineTo(right, y(level));
      ctx.stroke();
      ctx.fillText(level.toFixed(max - min < 2 ? 1 : 0), left - 6, y(level) + 4);
    }
    ctx.textAlign = 'left';
    ctx.fillText(timeline[0].date, left, height - 7);
    if (from !== until) {
      ctx.textAlign = 'right';
      ctx.fillText(timeline.at(-1).date, right, height - 7);
    }
    const marker = x(dateTime(timeline[selected].date));
    ctx.beginPath();
    ctx.strokeStyle = ink;
    ctx.moveTo(marker, top);
    ctx.lineTo(marker, bottom);
    ctx.stroke();
    for (let i = 0; i < colors.length; i++) {
      ctx.beginPath();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = colors[i];
      ctx.setLineDash(dashes[i]);
      let previous = false;
      for (const row of timeline) {
        if (!row.levels) { previous = false; continue; }
        const px = x(dateTime(row.date)), py = y(row.levels[i]);
        if (previous) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
        previous = true;
      }
      ctx.stroke();
      const level = timeline[selected].levels?.[i];
      if (level !== undefined) {
        ctx.beginPath();
        ctx.fillStyle = colors[i];
        ctx.arc(marker, y(level), 3.5, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
  }

  function move(index) {
    if (!timeline[index]) return;
    selected = index;
    slider.value = index;
    const row = timeline[index];
    slider.setAttribute('aria-valuetext', row.date);
    reading.replaceChildren();
    const date = document.createElement('strong');
    date.textContent = row.date;
    reading.append(date);
    for (let i = 0; i < currencies.length; i++) {
      const item = document.createElement('span');
      const quote = row.quotes[i];
      item.textContent = currencies[i] + ' ' + (row.levels ? row.levels[i].toFixed(2) : '—')
        + ' · ' + (typeof quote === 'string' ? quote + ' ' + currencies[i] + '/USD' : quote === null ? 'ND' : text.absent);
      reading.append(item);
    }
    redraw();
  }

  const pointer = event => {
    if (!plot || !timeline.length) return;
    const { left, right, from, until } = plot;
    const position = (event.clientX - canvas.getBoundingClientRect().left - left) / (right - left);
    const target = from + (until - from) * Math.min(1, Math.max(0, position));
    let nearest = selected, distance = Infinity;
    timeline.forEach((row, i) => {
      const candidate = Math.abs(dateTime(row.date) - target);
      if (candidate < distance) { distance = candidate; nearest = i; }
    });
    if (nearest !== selected) move(nearest);
  };
  canvas.addEventListener('pointermove', event => { if (event.pointerType === 'mouse' || event.buttons) pointer(event); });
  canvas.addEventListener('pointerdown', pointer);
  slider.addEventListener('input', () => move(Number(slider.value)));
  new ResizeObserver(redraw).observe(canvas);
  new MutationObserver(redraw).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return rows => {
    timeline = rows;
    slider.max = rows.length - 1;
    slider.disabled = rows.length < 2;
    move(rows.length - 1);
  };
}
