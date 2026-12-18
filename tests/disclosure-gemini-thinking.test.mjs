import assert from 'node:assert/strict';
import test from 'node:test';
import { geminiThinkingLevel, __test as llmTest } from '../functions/api/disclosures/_llm.js';

const filing = {
  corpName: '테스트', stockCode: '000000', corpCls: 'Y', reportName: '주요사항보고서(회사분할결정)',
  filerName: '테스트', receiptDate: '20261218', remarks: '', ruleScore: 8, rulePriority: 'high', ruleReasons: []
};
const answer = {
  summary: '회사분할 결정 공시입니다.', what_it_means: '사업 구조가 바뀔 수 있습니다.', watch_points: ['원문 확인'],
  impact: 'neutral', importance: 'medium', limitation: '메타데이터 기준 설명입니다.'
};

async function withFetch(handler, run) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  try { return await run(); } finally { globalThis.fetch = original; }
}

test('Flash-Lite keeps the minimal thinking level; other Gemini models get low', () => {
  assert.equal(geminiThinkingLevel('models/gemini-3.5-flash-lite'), 'minimal');
  assert.equal(geminiThinkingLevel('models/gemini-3.8-flash'), 'low');
  assert.equal(geminiThinkingLevel('models/gemini-3.8-flash', { DISCLOSURE_LLM_THINKING_LEVEL: 'medium' }), 'medium');
  assert.equal(geminiThinkingLevel('models/gemini-3.8-flash', { DISCLOSURE_LLM_THINKING_LEVEL: 'none' }), '');
  assert.equal(geminiThinkingLevel('models/gemini-3.8-flash', { DISCLOSURE_LLM_THINKING_LEVEL: 'bogus' }), 'low');
});

test('a model that refuses the thinking level is asked once more with no level', async () => {
  const bodies = [];
  const output = await withFetch(async (_url, init) => {
    const body = JSON.parse(init.body);
    bodies.push(body);
    if (body.generation_config.thinking_level) {
      return new Response(JSON.stringify({ error: { message: 'Thinking level THINKING_LEVEL_LOW is not supported for this model.' } }), { status: 400 });
    }
    return new Response(JSON.stringify({ model: body.model, output_text: JSON.stringify(answer) }), { status: 200 });
  }, () => llmTest.geminiAnalyze(filing, { GEMINI_API_KEY: 'k' }, 'gemini-3.8-flash'));
  assert.equal(bodies.length, 2);
  assert.equal(bodies[0].generation_config.thinking_level, 'low');
  assert.equal('thinking_level' in bodies[1].generation_config, false);
  assert.equal(output.result.impact, 'neutral');
});

test('other Gemini errors are not retried', async () => {
  let calls = 0;
  await withFetch(async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: { message: 'API key not valid' } }), { status: 400 });
  }, () => assert.rejects(llmTest.geminiAnalyze(filing, { GEMINI_API_KEY: 'k' }, 'gemini-3.8-flash')));
  assert.equal(calls, 1);
});

test('an AI request waits up to 60 seconds', () => {
  assert.equal(llmTest.REQUEST_TIMEOUT_MS, 60000);
});
