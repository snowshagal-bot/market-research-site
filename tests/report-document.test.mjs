import assert from 'node:assert/strict';
import test from 'node:test';
import { frameReportUpload, REPORT_DOCUMENT_END } from '../functions/_report-document.js';

test('explicit report document, script text and trailing comments are preserved byte for byte', () => {
  const source = '<!doctype html><!--before root--><HTML lang="en"><head><script>const literal = "</head><body>";</script><title>Report</title></head><style>p{color:red}</style><body><main>본문</main></body><!--after body--></HTML>\n<!--after root-->';
  assert.equal(frameReportUpload(source), source);
  assert.match(source, REPORT_DOCUMENT_END);
});

test('optional head, body and root tags are made explicit outside raw text and templates', () => {
  const metadata = '<title>Report</title><template><template><style>/* </template> */</style></template><span>template</span></template>';
  const article = '<main><p>Report</p><script>const x = "</body></html>";</script></main>';
  const expected = `<!doctype html><html lang="en"><head>${metadata}</head><body>${article}</body></html>`;
  assert.equal(frameReportUpload(`<!doctype html><html lang="en">${metadata}${article}`), expected);
  assert.equal(frameReportUpload(`<!doctype html><html lang="en"><head>${metadata}<body>${article}</html>`), expected);
  assert.equal(frameReportUpload(`<!doctype html><html lang="en"><head>${metadata}</head><body>${article}</body>`), expected);
});

test('unterminated raw head markup is not framed as a complete report', () => {
  assert.equal(frameReportUpload('<!doctype html><html><head><script>no closing script'), null);
});
