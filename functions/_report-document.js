// Only inspect the document prelude. The report's article, scripts and layout
// remain as supplied. A full upload, rather than the public asset stream, is
// the point at which it is safe to make optional document tags explicit.
const PRELUDE_TOKEN = /<!--[^]*?-->|<!doctype\b[^>]*>|<\/?([a-z][\w:-]*)(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>/iy;
const HEAD_VOID = new Set(['base', 'basefont', 'bgsound', 'link', 'meta']);
const HEAD_RAW = new Set(['noscript', 'noframes', 'script', 'style', 'title']);
const AFTER_HEAD_RAW = new Set(['noframes', 'script', 'style']);
export const REPORT_DOCUMENT_END = /<\/body\s*>\s*(?:<!--[^]*?-->\s*)*<\/html\s*>/i;

function nextTag(html, from) {
  const space = /[\t\n\f\r ]*/y;
  let at = from;
  for (;;) {
    space.lastIndex = at;
    at += space.exec(html)[0].length;
    PRELUDE_TOKEN.lastIndex = at;
    const token = PRELUDE_TOKEN.exec(html);
    if (!token) return { at, name: '', end: at, closing: false };
    if (token[1]) return { at, name: token[1].toLowerCase(), end: PRELUDE_TOKEN.lastIndex, closing: token[0][1] === '/' };
    at = PRELUDE_TOKEN.lastIndex;
  }
}

function afterRawText(html, tag) {
  const close = new RegExp(`</${tag.name}[\\t\\n\\f\\r ]*>`, 'gi');
  close.lastIndex = tag.end;
  return close.exec(html) ? close.lastIndex : -1;
}

function afterTemplate(html, from) {
  let depth = 1;
  let at = from;
  while ((at = html.indexOf('<', at)) >= 0) {
    PRELUDE_TOKEN.lastIndex = at;
    const token = PRELUDE_TOKEN.exec(html);
    if (!token) { at++; continue; }
    at = PRELUDE_TOKEN.lastIndex;
    const name = token[1]?.toLowerCase();
    const closing = token[0][1] === '/';
    if (name === 'template') {
      depth += closing ? -1 : 1;
      if (depth === 0) return at;
    } else if (!closing && HEAD_RAW.has(name)) {
      at = afterRawText(html, { name, end: at });
      if (at < 0) return -1;
    }
  }
  return -1;
}

function afterMetadata(html, tag, rawTags) {
  while (!tag.closing) {
    let next;
    if (HEAD_VOID.has(tag.name)) next = tag.end;
    else if (rawTags.has(tag.name)) next = afterRawText(html, tag);
    else if (tag.name === 'template') next = afterTemplate(html, tag.end);
    else break;
    if (next < 0) return null;
    tag = nextTag(html, next);
  }
  return tag;
}

function documentOpenings(html) {
  const edits = [];
  let tag = nextTag(html, 0);
  if (tag.name === 'html' && !tag.closing) tag = nextTag(html, tag.end);
  else edits.push([tag.at, '<html>']);
  if (tag.name === 'head' && !tag.closing) tag = nextTag(html, tag.end);
  else edits.push([tag.at, '<head>']);

  tag = afterMetadata(html, tag, HEAD_RAW);
  if (!tag) return null;
  if (tag.name === 'head' && tag.closing) {
    // HTML also processes metadata such as a style block after </head>.
    tag = afterMetadata(html, nextTag(html, tag.end), AFTER_HEAD_RAW);
    if (!tag) return null;
  } else {
    edits.push([tag.at, '</head>']);
  }
  if (tag.name !== 'body' || tag.closing) edits.push([tag.at, '<body>']);
  return edits;
}

function beforeTrailingComments(html, from) {
  let end = from;
  for (;;) {
    while (end > 0 && /[\t\n\f\r ]/.test(html[end - 1])) end--;
    if (!html.endsWith('-->', end)) return end;
    const start = html.lastIndexOf('<!--', end - 3);
    if (start < 0) return end;
    end = start;
  }
}

function closingPosition(html, name, at) {
  let end = beforeTrailingComments(html, at);
  if (html[end - 1] !== '>') return -1;
  end--;
  while (end > 0 && /[\t\n\f\r ]/.test(html[end - 1])) end--;
  const start = end - name.length - 2;
  return start >= 0 && html.slice(start, end).toLowerCase() === `</${name}` ? start : -1;
}

export function frameReportUpload(html) {
  const edits = documentOpenings(html);
  if (!edits) return null;
  const htmlEnd = closingPosition(html, 'html', html.length);
  const bodyBoundary = htmlEnd < 0 ? html.length : htmlEnd;
  if (closingPosition(html, 'body', bodyBoundary) < 0) edits.push([bodyBoundary, '</body>']);
  if (htmlEnd < 0) edits.push([html.length, '</html>']);
  let result = '';
  let copied = 0;
  for (const [at, markup] of edits) {
    result += html.slice(copied, at) + markup;
    copied = at;
  }
  return result + html.slice(copied);
}
