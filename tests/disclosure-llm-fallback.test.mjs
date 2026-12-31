import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeWithLlm, geminiRetryDelays, __test as llmTest } from '../functions/api/disclosures/_llm.js';
import { disclosureConfig } from '../functions/api/disclosures/_shared.js';

const filing = {
  corpName: '테스트', stockCode: '000000', corpCls: 'Y', reportName: '단일판매ㆍ공급계약체결',
  filerName: '테스트', receiptDate: '20261221', remarks: '', ruleScore: 12, rulePriority: 'high', ruleReasons: []
};
const answer = {
  summary: '공급계약 체결 공시입니다.', what_it_means: '매출에 영향을 줄 수 있습니다.', watch_points: ['계약상대방', '계약기간'],
  impact: 'positive', importance: 'high', limitation: '메타데이터 기준 설명입니다.'
};
const busy = () => new Response(JSON.stringify({ error: { message: 'gemini-3.8-flash is currently experiencing high demand.' } }), { status: 503 });
const geminiOk = body => new Response(JSON.stringify({ model: body.model, output_text: JSON.stringify(answer) }), { status: 200 });
const claudeOk = (extra = {}) => new Response(JSON.stringify({
  model: 'claude-haiku-5-5', stop_reason: 'end_turn',
  content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: JSON.stringify(answer) }],
  usage: { input_tokens: 900, output_tokens: 300 }, ...extra
}), { status: 200 });

async function withFetch(handler, run) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  try { return await run(); } finally { globalThis.fetch = original; }
}

const fakeDb = () => ({
  prepare: () => ({ bind: () => ({ all: async () => ({ results: [{ request_count: 1 }] }), run: async () => ({}), first: async () => null }) })
});

test('a busy Gemini is tried again after a wait, then answers', async () => {
  const waits = [];
  let calls = 0;
  const output = await withFetch(async (_url, init) => {
    calls += 1;
    return calls < 3 ? busy() : geminiOk(JSON.parse(init.body));
  }, () => llmTest.geminiAnalyzeWithRetry(filing, { GEMINI_API_KEY: 'k' }, 'gemini-3.8-flash', { wait: async ms => { waits.push(ms); } }));
  assert.equal(calls, 3);
  assert.deepEqual(waits, llmTest.GEMINI_RETRY_DELAYS_MS);
  assert.equal(output.provider, 'gemini');
});

test('Gemini gives up after its retries and does not retry other errors', async () => {
  let calls = 0;
  await assert.rejects(withFetch(async () => { calls += 1; return busy(); },
    () => llmTest.geminiAnalyzeWithRetry(filing, { GEMINI_API_KEY: 'k' }, 'gemini-3.8-flash', { wait: async () => {} })),
  error => error.upstreamStatus === 503);
  assert.equal(calls, llmTest.GEMINI_RETRY_DELAYS_MS.length + 1);

  calls = 0;
  await assert.rejects(withFetch(async () => { calls += 1; return new Response(JSON.stringify({ error: { message: 'bad request' } }), { status: 400 }); },
    () => llmTest.geminiAnalyzeWithRetry(filing, { GEMINI_API_KEY: 'k' }, 'gemini-3.8-flash', { wait: async () => {} })));
  assert.equal(calls, 1);
});

test('Claude gets the same prompt with a JSON schema and its answer is read from the text block', async () => {
  let request;
  const output = await withFetch(async (url, init) => {
    request = { url, headers: init.headers, body: JSON.parse(init.body) };
    return claudeOk();
  }, () => llmTest.anthropicAnalyze(filing, { ANTHROPIC_API_KEY: 'sk-ant-test' }, 'claude-haiku-5-5'));
  assert.equal(request.url, llmTest.ANTHROPIC_MESSAGES_URL);
  assert.equal(request.headers['x-api-key'], 'sk-ant-test');
  assert.ok(request.headers['anthropic-version']);
  assert.equal(request.body.model, 'claude-haiku-5-5');
  assert.equal(request.body.messages[0].content, llmTest.analysisPrompt(filing));
  assert.equal(request.body.output_config.format.type, 'json_schema');
  assert.equal('temperature' in request.body, false);
  assert.equal(output.provider, 'anthropic');
  assert.equal(output.model, 'claude-haiku-5-5');
  assert.deepEqual(output.result.watch_points, answer.watch_points);
  assert.equal(output.inputTokens, 900);
});

test('a Claude refusal or error is reported without the key', async () => {
  await assert.rejects(withFetch(async () => claudeOk({ stop_reason: 'refusal', content: [] }),
    () => llmTest.anthropicAnalyze(filing, { ANTHROPIC_API_KEY: 'k' })), error => error.code === 'LLM_REFUSED');
  await assert.rejects(withFetch(async () => new Response(JSON.stringify({ error: { message: 'invalid x-api-key sk-ant-abc123' } }), { status: 401 }),
    () => llmTest.anthropicAnalyze(filing, { ANTHROPIC_API_KEY: 'k' })),
  error => error.code === 'ANTHROPIC_API_ERROR' && !error.message.includes('sk-ant-abc123'));
});

test('a Claude API key alone makes Claude Haiku the fallback', () => {
  assert.equal(disclosureConfig({ GEMINI_API_KEY: 'g' }).fallbackProvider, 'none');
  const config = disclosureConfig({ GEMINI_API_KEY: 'g', ANTHROPIC_API_KEY: 'a' });
  assert.equal(config.fallbackProvider, 'anthropic');
  assert.equal(config.fallbackModel, 'claude-haiku-5-5');
  assert.equal(disclosureConfig({ GEMINI_API_KEY: 'g', ANTHROPIC_API_KEY: 'a', DISCLOSURE_LLM_FALLBACK_PROVIDER: 'none' }).fallbackProvider, 'none');
  assert.equal(disclosureConfig({ DISCLOSURE_LLM_PROVIDER: 'claude', ANTHROPIC_API_KEY: 'a' }).primaryModel, 'claude-haiku-5-5');
});

test('retry waits can be set, and bad values keep the defaults', () => {
  assert.deepEqual(geminiRetryDelays({}), llmTest.GEMINI_RETRY_DELAYS_MS);
  assert.deepEqual(geminiRetryDelays({ DISCLOSURE_LLM_RETRY_DELAYS_MS: '0,0' }), [0, 0]);
  assert.deepEqual(geminiRetryDelays({ DISCLOSURE_LLM_RETRY_DELAYS_MS: 'soon' }), llmTest.GEMINI_RETRY_DELAYS_MS);
});

test('when a busy Gemini still fails after retries, the commentary comes from Claude and says so', async () => {
  const urls = [];
  const output = await withFetch(async url => {
    urls.push(url);
    return url === llmTest.ANTHROPIC_MESSAGES_URL ? claudeOk() : busy();
  }, () => analyzeWithLlm({
    filing,
    env: { GEMINI_API_KEY: 'g', DISCLOSURE_LLM_MODEL: 'gemini-3.8-flash', ANTHROPIC_API_KEY: 'a', DISCLOSURE_LLM_RETRY_DELAYS_MS: '0,0' },
    db: fakeDb()
  }));
  assert.deepEqual(urls, [llmTest.GEMINI_INTERACTIONS_URL, llmTest.GEMINI_INTERACTIONS_URL, llmTest.GEMINI_INTERACTIONS_URL, llmTest.ANTHROPIC_MESSAGES_URL]);
  assert.equal(output.provider, 'anthropic');
  assert.equal(output.model, 'claude-haiku-5-5');
});
