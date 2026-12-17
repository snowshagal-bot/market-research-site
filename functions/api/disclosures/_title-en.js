/**
 * English titles for DART disclosures, from a fixed table.
 *
 * DART report names are fixed form names ("단일판매ㆍ공급계약체결"), optionally
 * wrapped in a correction prefix ("[기재정정]") and followed by standard
 * qualifiers ("(자회사의 주요경영사항)", "(공정공시)"). Every part has to be
 * in the tables below; a name with any unknown part gets no English title
 * (null) rather than a guess. There is no model call and no database read: the
 * feed computes this from the report name it already has.
 *
 * To switch the English titles off without a deploy, set the Pages variable
 * DISCLOSURE_TITLE_EN=off (read in _feed-data.js).
 */

export const CORRECTION_PREFIX_EN = {
  기재정정: '[Amended]',
  첨부정정: '[Attachment Amended]',
  첨부추가: '[Attachment Added]',
  변경등록: '[Registration Changed]',
  발행조건확정: '[Final Offering Terms]',
  정정제출요구: '[Amendment Requested]',
  정정명령부과: '[Amendment Ordered]'
};

// Keys are written as DART writes them; lookups ignore spaces and the
// middle-dot variant (ㆍ · ・).
const FORMS = {
  // Contracts, investment and assets
  '단일판매ㆍ공급계약체결': 'Single Sales or Supply Contract',
  '단일판매ㆍ공급계약해지': 'Termination of Single Sales or Supply Contract',
  '신규시설투자등': 'New Facility Investment',
  '유형자산양수결정': 'Decision to Acquire Tangible Assets',
  '유형자산양도결정': 'Decision to Dispose of Tangible Assets',
  '타법인주식및출자증권취득결정': 'Decision to Acquire Shares or Equity of Another Company',
  '타법인주식및출자증권처분결정': 'Decision to Dispose of Shares or Equity of Another Company',
  '타법인주식및출자증권양수결정': 'Decision to Acquire Shares or Equity of Another Company',
  '타법인주식및출자증권양도결정': 'Decision to Dispose of Shares or Equity of Another Company',
  '영업양수결정': 'Decision to Acquire a Business',
  '영업양도결정': 'Decision to Transfer a Business',

  // Earnings
  '영업(잠정)실적': 'Preliminary Operating Results',
  '연결재무제표기준영업(잠정)실적': 'Preliminary Operating Results (Consolidated)',
  '영업실적등에대한전망': 'Earnings Forecast',
  '연결재무제표기준영업실적등에대한전망': 'Earnings Forecast (Consolidated)',
  '매출액또는손익구조30%(대규모법인은15%)이상변경': 'Change of 30% or More in Revenue or Profit (15% for Large Companies)',
  '연결재무제표기준매출액또는손익구조30%(대규모법인은15%)이상변경': 'Change of 30% or More in Revenue or Profit (15% for Large Companies, Consolidated)',
  '매출액또는손익구조30%(대규모법인은15%)이상변동': 'Change of 30% or More in Revenue or Profit (15% for Large Companies)',
  '연결재무제표기준매출액또는손익구조30%(대규모법인은15%)이상변동': 'Change of 30% or More in Revenue or Profit (15% for Large Companies, Consolidated)',

  // Treasury shares and shareholder returns
  '자기주식취득결정': 'Decision to Acquire Treasury Shares',
  '자기주식처분결정': 'Decision to Dispose of Treasury Shares',
  '자기주식소각결정': 'Decision to Cancel Treasury Shares',
  '주식소각결정': 'Decision to Cancel Shares',
  '자기주식취득신탁계약체결결정': 'Decision to Sign a Treasury Share Acquisition Trust Contract',
  '자기주식취득신탁계약해지결정': 'Decision to Terminate a Treasury Share Acquisition Trust Contract',
  '자기주식취득결과보고서': 'Report on Treasury Share Acquisition Results',
  '자기주식처분결과보고서': 'Report on Treasury Share Disposal Results',
  '현금ㆍ현물배당결정': 'Decision on Cash or In-Kind Dividend',
  '주식배당결정': 'Decision on Stock Dividend',

  // Capital raising and equity-linked bonds
  '유상증자결정': 'Decision on Paid-In Capital Increase',
  '무상증자결정': 'Decision on Bonus Issue',
  '유무상증자결정': 'Decision on Paid-In Capital Increase and Bonus Issue',
  '감자결정': 'Decision on Capital Reduction',
  '전환사채권발행결정': 'Decision to Issue Convertible Bonds',
  '신주인수권부사채권발행결정': 'Decision to Issue Bonds with Warrants',
  '교환사채권발행결정': 'Decision to Issue Exchangeable Bonds',
  '전환사채(해외전환사채포함)발행후만기전사채취득': 'Repurchase of Convertible Bonds (Incl. Overseas) Before Maturity',
  '교환사채(해외교환사채포함)발행후만기전사채취득': 'Repurchase of Exchangeable Bonds (Incl. Overseas) Before Maturity',
  '신주인수권부사채(해외신주인수권부사채포함)발행후만기전사채취득': 'Repurchase of Bonds with Warrants (Incl. Overseas) Before Maturity',
  '전환가액의조정': 'Adjustment of Conversion Price',
  '특수관계인의유상증자참여': 'Related Party Participation in Paid-In Capital Increase',
  '유상증자또는주식관련사채등의청약결과': 'Subscription Results of Capital Increase or Equity-Linked Bonds',
  '유상증자또는주식관련사채등의발행결과': 'Issuance Results of Capital Increase or Equity-Linked Bonds',
  '유상증자신주발행가액': 'New Share Issue Price for Paid-In Capital Increase',
  '유상증자1차발행가액결정': 'First Issue Price Set for Paid-In Capital Increase',
  '유상증자최종발행가액확정': 'Final Issue Price Set for Paid-In Capital Increase',
  '증권신고서(지분증권)': 'Registration Statement (Equity Securities)',
  '증권신고서(채무증권)': 'Registration Statement (Debt Securities)',
  '증권신고서(합병)': 'Registration Statement (Merger)',
  '증권신고서(분할)': 'Registration Statement (Company Split)',
  '증권신고서(주식의포괄적교환ㆍ이전)': 'Registration Statement (Comprehensive Share Exchange or Transfer)',
  '투자설명서': 'Prospectus',

  // Corporate structure and control
  '회사합병결정': 'Decision on Merger',
  '회사분할결정': 'Decision on Company Split',
  '회사분할합병결정': 'Decision on Split-Merger',
  // 주식이전 is the legal "comprehensive share transfer" (usually forming a
  // holding company), not a plain sale of shares, hence "Comprehensive".
  '주식교환ㆍ이전결정': 'Decision on Comprehensive Share Exchange or Transfer',
  '최대주주변경': 'Change of Largest Shareholder',
  '최대주주변경을수반하는주식담보제공계약체결': 'Share Pledge Agreement That May Change the Largest Shareholder',
  '최대주주변경을수반하는주식양수도계약체결': 'Share Purchase Agreement Changing the Largest Shareholder',
  '최대주주등소유주식변동신고서': 'Report on Changes in Shares Held by the Largest Shareholder',
  '대표이사변경': 'Change of CEO',
  '기업설명회(IR)개최': 'Investor Relations (IR) Meeting',
  '주주총회소집결의': 'Resolution to Convene a Shareholders’ Meeting',

  // Legal and financial burdens, listing risk
  '소송등의제기': 'Lawsuit Filed',
  '소송등의제기ㆍ신청': 'Lawsuit or Legal Petition Filed',
  '소송등의판결ㆍ결정': 'Court Ruling or Decision',
  '생산중단': 'Production Halt',
  '영업정지': 'Business Suspension',
  '횡령ㆍ배임혐의발생': 'Alleged Embezzlement or Breach of Trust',
  '횡령ㆍ배임사실확인': 'Confirmed Embezzlement or Breach of Trust',
  '타인에대한채무보증결정': 'Decision to Guarantee Debt of Others',
  '타인에대한담보제공결정': 'Decision to Provide Collateral for Others',
  '금전대여결정': 'Decision to Lend Money',
  '채무인수결정': 'Decision to Assume Debt',
  '감사보고서제출': 'Audit Report Submitted',
  '주권매매거래정지': 'Trading Halt',
  '주권매매거래정지해제': 'Trading Halt Lifted',
  '권리락': 'Ex-Rights',
  '관리종목지정': 'Designated as an Administrative Issue',
  '관리종목지정해제': 'Administrative Issue Designation Lifted',

  // Other management matters
  '투자판단관련주요경영사항': 'Major Management Matters Relevant to Investment Decisions',
  '기타주요경영사항': 'Other Major Management Matters'
};

const QUALIFIERS = {
  // A filing made because of a subsidiary's event. Said explicitly so it does
  // not read as the parent company's own decision.
  '자회사의주요경영사항': 'by Subsidiary',
  '종속회사의주요경영사항': 'by Consolidated Subsidiary',
  '공정공시': 'Fair Disclosure',
  '자율공시': 'Voluntary Disclosure',
  '안내공시': 'Notice',
  '경영권분쟁소송': 'Management Control Dispute',
  '최대주주변경시': 'Upon Change of Largest Shareholder',
  '주식병합': 'Reverse Stock Split',
  '주식분할': 'Stock Split',
  '유상증자': 'Paid-In Capital Increase',
  '무상증자': 'Bonus Issue',
  '감자': 'Capital Reduction',
  '일반공모증자-소액공모': 'General Public Offering, Small-Scale'
};

// "효력발생안내( 2026.8.28. 제출 증권신고서(지분증권) )": a notice about an
// earlier filing. The date is copied as written.
const NOTICE_ABOUT_FILING = {
  효력발생안내: 'Effectiveness Notice',
  정정신고서제출요구: 'Request for Amended Filing'
};

function normalize(text) {
  return String(text || '').replace(/[·・]/g, 'ㆍ').replace(/\s+/g, '');
}

const FORM_INDEX = new Map(Object.entries(FORMS).map(([ko, en]) => [normalize(ko), en]));
const QUALIFIER_INDEX = new Map(Object.entries(QUALIFIERS).map(([ko, en]) => [normalize(ko), en]));

/** Splits a trailing balanced "(...)" group off, or returns null. */
function splitTrailingGroup(text) {
  if (!text.endsWith(')')) return null;
  let depth = 0;
  for (let i = text.length - 1; i >= 0; i -= 1) {
    if (text[i] === ')') depth += 1;
    else if (text[i] === '(') {
      depth -= 1;
      if (depth === 0) return i === 0 ? null : { head: text.slice(0, i), inner: text.slice(i + 1, -1) };
    }
  }
  return null;
}

function translateCore(core) {
  const direct = FORM_INDEX.get(core);
  if (direct) return direct;
  const major = /^주요사항보고서\((.+)\)$/.exec(core);
  if (major) {
    const inner = FORM_INDEX.get(major[1]);
    return inner ? `Material Event Report: ${inner}` : null;
  }
  return null;
}

function translateBody(body) {
  const qualifiers = [];
  let core = body;
  // Exact form names win over peeling (e.g. "증권신고서(합병)").
  while (!translateCore(core)) {
    const group = splitTrailingGroup(core);
    if (!group) return null;
    const qualifier = QUALIFIER_INDEX.get(group.inner);
    if (!qualifier) return null;
    qualifiers.unshift(qualifier);
    core = group.head;
  }
  const base = translateCore(core);
  if (!qualifiers.length) return base;
  // "Preliminary Operating Results (Consolidated)" + "Fair Disclosure" reads
  // as one bracket: "(Consolidated, Fair Disclosure)".
  return base.endsWith(')')
    ? `${base.slice(0, -1)}, ${qualifiers.join(', ')})`
    : `${base} (${qualifiers.join(', ')})`;
}

function translateNotice(raw) {
  const match = /^\s*(효력발생안내|정정신고서제출요구)\s*\(\s*(\d{4}\.\s?\d{1,2}\.\s?\d{1,2}\.?)\s*제출\s*(.+?)\s*\)\s*$/.exec(raw);
  if (!match) return null;
  const about = translateBody(normalize(match[3]));
  if (!about) return null;
  return `${NOTICE_ABOUT_FILING[match[1]]} (${about} filed ${match[2].replace(/\s+/g, '')})`;
}

/**
 * English for a DART report name, or null when any part of it is not in the
 * table.
 */
export function translateReportName(reportName) {
  const raw = String(reportName || '').trim();
  if (!raw) return null;
  const prefixMatch = /^\[([^\]]+)\]\s*/.exec(raw);
  let prefix = '';
  let rest = raw;
  if (prefixMatch) {
    prefix = CORRECTION_PREFIX_EN[prefixMatch[1].replace(/\s+/g, '')];
    if (!prefix) return null;
    rest = raw.slice(prefixMatch[0].length);
  }
  const body = translateNotice(rest) || translateBody(normalize(rest));
  if (!body) return null;
  return prefix ? `${prefix} ${body}` : body;
}

/** English for a correction prefix such as "[기재정정]", or null. */
export function translateCorrectionType(correctionType) {
  const match = /^\[([^\]]+)\]$/.exec(String(correctionType || '').trim());
  return match ? (CORRECTION_PREFIX_EN[match[1].replace(/\s+/g, '')] || null) : null;
}
