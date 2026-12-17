import assert from 'node:assert/strict';
import test from 'node:test';

import { translateCorrectionType, translateReportName } from '../functions/api/disclosures/_title-en.js';
import { loadDisclosureFeed } from '../functions/api/disclosures/_feed-data.js';
import { renderDisclosureFeed } from '../functions/_initial-html.js';
import { seededDatabase } from './helpers/initial-html-fixtures.mjs';

test('report names map through the fixed form table, prefixes and qualifiers included', () => {
  const cases = {
    '단일판매ㆍ공급계약체결': 'Single Sales or Supply Contract',
    '단일판매·공급계약체결': 'Single Sales or Supply Contract',
    '[기재정정]단일판매ㆍ공급계약체결': '[Amended] Single Sales or Supply Contract',
    '주요사항보고서(자기주식취득결정)': 'Material Event Report: Decision to Acquire Treasury Shares',
    '연결재무제표기준영업(잠정)실적(공정공시)': 'Preliminary Operating Results (Consolidated, Fair Disclosure)',
    '[기재정정]주요사항보고서(회사합병결정)(자회사의 주요경영사항)': '[Amended] Material Event Report: Decision on Merger (by Subsidiary)',
    '유상증자결정(종속회사의주요경영사항)': 'Decision on Paid-In Capital Increase (by Consolidated Subsidiary)',
    '[첨부정정]증권신고서(합병)': '[Attachment Amended] Registration Statement (Merger)',
    '주요사항보고서(주식교환ㆍ이전결정)': 'Material Event Report: Decision on Comprehensive Share Exchange or Transfer',
    '주권매매거래정지              (주식병합)': 'Trading Halt (Reverse Stock Split)',
    '효력발생안내( 2026.8.28. 제출 증권신고서(지분증권) )': 'Effectiveness Notice (Registration Statement (Equity Securities) filed 2026.8.28.)',
    '정정신고서제출요구( 2026.11.27. 제출 증권신고서(합병) )': 'Request for Amended Filing (Registration Statement (Merger) filed 2026.11.27.)'
  };
  for (const [ko, en] of Object.entries(cases)) assert.equal(translateReportName(ko), en, ko);
});

test('anything outside the table gets no English title instead of a guess', () => {
  for (const name of [
    '',
    null,
    '기타시장안내              (개선기간 종료에 따른 상장폐지 여부 결정 안내)',
    '알수없는서식',
    '단일판매ㆍ공급계약체결(처음보는수식어)',
    '[모르는접두어]단일판매ㆍ공급계약체결',
    '주요사항보고서(<script>alert("x")</script>)'
  ]) assert.equal(translateReportName(name), null, String(name));
  assert.equal(translateCorrectionType('[기재정정]'), '[Amended]');
  assert.equal(translateCorrectionType(''), null);
});

test('the feed carries English titles, and DISCLOSURE_TITLE_EN=off removes them', async () => {
  const db = await seededDatabase();
  try {
    const now = new Date('2026-09-16T09:00:00Z');
    const on = await loadDisclosureFeed({ COMMENTS_DB: db }, { queryDate: '2026-09-16', showAll: true, now });
    const amended = on.items.find(item => item.fact.reportName === '[기재정정]단일판매ㆍ공급계약체결');
    assert.equal(amended.fact.reportNameEn, '[Amended] Single Sales or Supply Contract');
    assert.equal(amended.fact.correctionTypeEn, '[Amended]');
    const hostile = on.items.find(item => item.fact.reportName.includes('<script>'));
    assert.equal(hostile.fact.reportNameEn, null);

    const off = await loadDisclosureFeed({ COMMENTS_DB: db, DISCLOSURE_TITLE_EN: 'off' }, { queryDate: '2026-09-16', showAll: true, now });
    assert.ok(off.items.every(item => !('reportNameEn' in item.fact) && !('correctionTypeEn' in item.fact)));

    const koHtml = renderDisclosureFeed(on, { lang: 'ko', isExpanded: true });
    assert.match(koHtml, /<h3 class="disclosure-report-title">\[기재정정\]단일판매ㆍ공급계약체결<\/h3>\s*<p class="disclosure-report-title-alt" lang="en">\[Amended\] Single Sales or Supply Contract<\/p>/);
    const enHtml = renderDisclosureFeed(on, { lang: 'en', isExpanded: true });
    assert.match(enHtml, /<h3 class="disclosure-report-title">\[Amended\] Single Sales or Supply Contract<\/h3>\s*<p class="disclosure-report-title-alt" lang="ko">\[기재정정\]단일판매ㆍ공급계약체결<\/p>/);
    assert.match(enHtml, /<span class="disclosure-correction-tag">\[Amended\]<\/span>/);
    assert.doesNotMatch(renderDisclosureFeed(off, { lang: 'ko', isExpanded: true }), /disclosure-report-title-alt/);
  } finally {
    db.close();
  }
});
