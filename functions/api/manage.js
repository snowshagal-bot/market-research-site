import { readPublicationSearch, searchPublicationEntries } from "./_search-index.js";
import { enqueuePublication, publicationRunnerEnabled, replayPublication } from './_publication-queue.js';
import { extractGlossaryTerms } from "../_glossary.js";
import { findLateCoverStyle, lateCoverStyleMessage } from "../_cover-style.js";
import { frameReportUpload } from "../_report-document.js";
import { SOCIAL_REPORT_CARD_DIR } from "../_seo.js";
import { customShareCardProblem } from "../_share-image.js";
import { hasActiveLinkReview, reportLinkDiagnostics } from "../_report-links.js";
import { isHumanAdminHost, validateHumanAdminMutation } from "../_host-policy.js";
import { requireAdminMutation } from "../_auth.js";
import "../../assets/report-metadata.js";
import {
  MAX_POST_TAGS,
  parseAndValidateTags,
  translationPartners
} from "../_tags.js";

const OWNER = "snowshagal-bot";
const REPO = "market-research-site";
const BRANCH = "main";
const API_VERSION = "2026-03-10";
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_COVER_BYTES = 4 * 1024 * 1024;
const MAX_TAKEAWAY_LENGTH = 400;

const TYPE_LABELS = {
  daily: "주식 리포트",
  weekly: "위클리 리포트",
  research: "비정기 리서치",
  basics: "시장 입문",
  note: "투자 인사이트",
};
const EN_TYPE_LABELS = {
  daily: "Daily",
  weekly: "Weekly",
  research: "Research",
  basics: "Market Basics",
  note: "Investment Insights",
};

function postLanguage(post) {
  return post?.lang === "en" ? "en" : "ko";
}

function typeLabel(type, lang) {
  return lang === "en" ? EN_TYPE_LABELS[type] : TYPE_LABELS[type];
}

// A description saved here is the editor's own words or ''. Posts published
// before the publisher stopped writing category sentences still carry one;
// saving such a post with that description untouched keeps it exactly as it
// is (history is corrected separately, not by an unrelated edit), but a
// category sentence is never newly written.
function managedDescription(submitted, existing) {
  const metadata = globalThis.REPORT_METADATA;
  const text = String(submitted ?? "").trim();
  if (!metadata.isCategoryBoilerplate(text)) return text;
  return metadata.normalizeMetadataText(text) === metadata.normalizeMetadataText(existing) ? existing : "";
}

function reply(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function encodeRepoPath(path) {
  return path.split("/").map(encodeURIComponent).join("/");
}

// The search index read back here is several megabytes. A plain loop copies it
// in milliseconds; Uint8Array.from with a mapping callback calls a function per
// byte and took the update past the Worker CPU limit (Cloudflare 1102, a 503).
function decodeBase64Utf8(value) {
  const binary = atob(value.replace(/\s/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new TextDecoder().decode(bytes);
}

function encodeBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function secretsMatch(left, right) {
  if (!left || !right || left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

function githubHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "market-research-site-admin",
  };
}

// A failure the upstream did not author: an edge between here and GitHub gave
// up on the request. Nothing was decided, so the call can simply be made again.
const TRANSIENT_STATUS = new Set([408, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524]);
const GH_ATTEMPTS = 3;

/**
 * Git objects are addressed by the hash of their content: creating the same
 * blob, tree or commit twice yields the same object and no second effect, so
 * these calls can be repeated safely. Moving a branch reference cannot, and
 * never is.
 */
function isRepeatable(method, path) {
  if (method === "GET") return true;
  return method === "POST" && ["/git/blobs", "/git/trees", "/git/commits"].includes(path);
}

async function gh(token, path, options = {}) {
  const method = String(options.method || "GET").toUpperCase();
  const attempts = isRepeatable(method, path) ? GH_ATTEMPTS : 1;
  let lastError = null;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (attempt > 1) await new Promise(resolve => setTimeout(resolve, 500 * (attempt - 1)));
    const { raw, ...fetchOptions } = options;

    let response;
    try {
      response = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}${path}`, {
        ...fetchOptions,
        headers: {
          ...githubHeaders(token),
          ...(options.headers || {}),
        },
      });
    } catch (cause) {
      // The request never produced a response at all.
      lastError = new Error(`GitHub ${method} ${path} 요청이 실패했습니다: ${cause?.message || cause}`);
      lastError.status = 0;
      continue;
    }

    const text = await response.text();
    // A raw read is the file itself, not JSON about it.
    if (raw && response.ok) return text;
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = { message: text };
    }

    if (response.ok) return body;

    // An edge that rejects the request answers in its own words — "error code:
    // 520" and nothing else — so the endpoint and status are recorded here.
    const detail = body?.message ? `: ${String(body.message).replace(/\s+/g, " ").trim().slice(0, 200)}` : "";
    const error = new Error(`GitHub ${method} ${path} → ${response.status}${detail}`);
    error.status = response.status;
    error.body = body;
    lastError = error;
    if (!TRANSIENT_STATUS.has(response.status)) throw error;
  }

  throw lastError;
}

async function readRepoText(token, path, ref) {
  const file = await gh(token, `/contents/${encodeRepoPath(path)}?ref=${encodeURIComponent(ref)}`);
  if (typeof file?.content === "string" && file.content.trim()) {
    return decodeBase64Utf8(file.content);
  }
  if (!file?.sha) throw new Error(`${path} 파일 내용을 찾을 수 없습니다.`);

  // A file over 1 MB (the search index) comes back without its content. Its
  // blob is read raw: as base64 inside JSON it would be held three times over
  // (the response, the base64 text, the decoded bytes) on the way to a string,
  // and that is what pushed a publish past the Worker memory limit.
  const text = await gh(token, `/git/blobs/${encodeURIComponent(file.sha)}`, {
    raw: true,
    // Same spelling as githubHeaders, so this replaces its Accept instead of
    // joining it ("…github+json, …raw+json" would get the JSON form back).
    headers: { Accept: "application/vnd.github.raw+json" }
  });
  if (typeof text !== "string" || !text.trim()) {
    throw new Error(`${path} Git blob 내용을 읽을 수 없습니다.`);
  }
  return text;
}

/**
 * Whether a file is in the repository at this ref. Deleting a path that is
 * not in the base tree fails the whole commit, so anything derived — like a
 * cover's thumbnail, which older posts may lack — is only deleted once it is
 * known to be there. A lookup that fails for any reason counts as absent.
 */
async function repoFileExists(token, path, ref) {
  try {
    const file = await gh(token, `/contents/${encodeRepoPath(path)}?ref=${encodeURIComponent(ref)}`);
    return Boolean(file?.sha);
  } catch {
    return false;
  }
}

function isFile(value) {
  return value && typeof value === "object" && typeof value.arrayBuffer === "function";
}

function isStandaloneHtml(source) {
  return /<!doctype\s+html/i.test(source) && /<html(?:\s|>)/i.test(source) && /<\/html>/i.test(source);
}

function coverExtension(file) {
  const allowedExtensions = {
    "image/jpeg": ["jpg", "jpeg"],
    "image/png": ["png"],
    "image/webp": ["webp"],
  };
  const filenameExtension = String(file?.name || "").split(".").pop()?.toLowerCase() || "";
  if (!allowedExtensions[file?.type]?.includes(filenameExtension)) return "";
  return file.type === "image/jpeg" ? "jpg" : filenameExtension;
}

function isManagedPath(path, root) {
  if (typeof path !== "string" || path.includes("\\") || path.startsWith("/") || path.includes("\0")) return false;
  const segments = path.split("/");
  return segments.length >= 2
    && segments[0] === root
    && segments.slice(1).every((segment) => segment && segment !== "." && segment !== "..");
}

function extractSearchText(html) {
  if (!html) return '';
  let clean = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<header\b[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<dialog\b[\s\S]*?<\/dialog>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '');

  const boilerplates = [
    /SNOWSHAGAL/gi,
    /MARKET RESEARCH/gi,
    /시장을 읽어주는 사이트/gi,
    /본 사이트의 리서치와 해설은 정보 제공을 목적으로 하며[^.]+투자자문[^.]+않습니다\.?/gi,
    /This site's research and commentary are for informational purposes only[^.]+investment advice[^.]*\.?/gi,
    /Scroll down for the report/gi,
    /Read report/gi,
    /리포트 보기/gi,
    /리포트 읽기/gi,
    /Tistory/gi
  ];
  for (const bp of boilerplates) clean = clean.replace(bp, ' ');
  return clean.replace(/\s+/g, ' ').trim();
}

function sortPosts(posts) {
  return posts.sort((left, right) => {
    const dateOrder = String(right.reportDate || right.date || "").localeCompare(String(left.reportDate || left.date || ""));
    if (dateOrder) return dateOrder;
    return String(right.registeredAt || "").localeCompare(String(left.registeredAt || ""));
  });
}

function postsJavaScript(posts) {
  return `window.RESEARCH_POSTS = ${JSON.stringify(posts, null, 2)};\n`;
}

function metadataEntries(posts) {
  return [
    {
      path: "data/posts.json",
      mode: "100644",
      type: "blob",
      content: `${JSON.stringify(posts, null, 2)}\n`,
    },
    {
      path: "data/posts.js",
      mode: "100644",
      type: "blob",
      content: postsJavaScript(posts),
    },
  ];

}

function deletedEntry(path) {
  return { path, mode: "100644", type: "blob", sha: null };
}

function hasMatchingUniqueIds(posts, searchIndex) {
  if (!Array.isArray(posts) || !Array.isArray(searchIndex)) return false;
  const postIds = posts.map(x => x?.id).filter(Boolean);
  const indexIds = searchIndex.map(x => x?.id).filter(Boolean);

  if (postIds.length !== posts.length) return false;
  if (indexIds.length !== searchIndex.length) return false;

  const postSet = new Set(postIds);
  const indexSet = new Set(indexIds);

  if (postSet.size !== postIds.length) return false;
  if (indexSet.size !== indexIds.length) return false;
  if (postSet.size !== indexSet.size) return false;

  return [...postSet].every(id => indexSet.has(id));
}

async function currentRef(token) {
  return gh(token, `/git/ref/heads/${BRANCH}`);
}

/**
 * Turns tree entries that carry file content into blob references.
 *
 * A tree that inlines every file puts the whole search index, both body shards
 * and the posts files into a single request — several megabytes that grow with
 * every report published, and a request that large is what an edge refuses
 * without saying why. Written as blobs first, each file travels on its own and
 * the tree itself is a short list of hashes. What lands in the commit is
 * identical either way: a tree entry naming a blob's hash and one carrying that
 * blob's content mean the same thing to Git. Entries that already name a sha —
 * an uploaded cover, or a null sha marking a deletion — pass straight through.
 */
async function toBlobEntries(token, entries) {
  const resolved = [];
  for (const entry of entries) {
    const built = typeof entry?.build === "function";
    if (typeof entry?.content !== "string" && !built) {
      resolved.push(entry);
      continue;
    }
    const blob = await gh(token, "/git/blobs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: built ? entry.build() : entry.content, encoding: "utf-8" }),
    });
    const { content, build, ...rest } = entry;
    resolved.push({ ...rest, sha: blob.sha });
  }
  return resolved;
}

async function createCommit(token, parentSha, baseTreeSha, entries, message) {
  const tree = await gh(token, "/git/trees", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ base_tree: baseTreeSha, tree: await toBlobEntries(token, entries) }),
  });
  return gh(token, "/git/commits", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, tree: tree.sha, parents: [parentSha] }),
  });
}

async function updateRef(token, originalSha, commitSha) {
  const latestRef = await currentRef(token);
  if (latestRef.object.sha !== originalSha) return false;
  await gh(token, `/git/refs/heads/${BRANCH}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sha: commitSha, force: false }),
  });
  return true;
}

function cleanInlineText(str) {
  return String(str || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function countUnits(text, isEn = false) {
  if (!text) return 0;
  if (isEn) return text.split(/\s+/).filter(Boolean).length;
  return text.replace(/\s+/g, '').length;
}


function removeSourceGlossaryContainers(html) {
  if (!html) return '';

  let raw = String(html);

  // 1. Details elements handling (parser/depth tracking)
  let cursor = 0;
  let result = '';
  const detailsPattern = /<details\b([^>]*)>/gi;
  let dMatch;

  while ((dMatch = detailsPattern.exec(raw)) !== null) {
    const startIndex = dMatch.index;
    result += raw.slice(cursor, startIndex);

    const attrs = dMatch[1];
    const isOpen = /\bopen\b/i.test(attrs);

    let depth = 1;
    let pos = detailsPattern.lastIndex;
    const subPattern = /<\/?details\b[^>]*>/gi;
    subPattern.lastIndex = pos;

    let subMatch;
    let endIndex = raw.length;
    while ((subMatch = subPattern.exec(raw)) !== null) {
      if (subMatch[0].startsWith('</')) {
        depth--;
        if (depth === 0) {
          endIndex = subMatch.index + subMatch[0].length;
          break;
        }
      } else if (!subMatch[0].endsWith('/>')) {
        depth++;
      }
    }

    const fullDetails = raw.slice(startIndex, endIndex);
    cursor = endIndex;
    detailsPattern.lastIndex = cursor;

    const summaryMatch = fullDetails.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
    const summaryText = summaryMatch ? summaryMatch[1].replace(/<[^>]+>/g, '').trim() : '';

    const isSource = /출처|자료와\s*출처|데이터\s*기준|참고자료|sources?|references?|citations?|cited\s*material/i.test(summaryText) ||
                     /id=["'](?:detail-sources|src)["']|class=["'][^"']*\bsrc\b/i.test(attrs);
    const isGlossary = /용어|glossary|key\s*terms?|definitions?/i.test(summaryText) ||
                       /id=["']detail-glossary["']|class=["'][^"']*\bgloss\b/i.test(attrs);

    if (!isSource && !isGlossary && isOpen) {
      const inner = fullDetails.replace(/^<details\b[^>]*>/i, '').replace(/<\/details>$/i, '');
      result += ' ' + inner + ' ';
    } else {
      result += ' ';
    }
  }
  result += raw.slice(cursor);
  raw = result;

  // 2. Container blocks with source/glossary classes or ids (nested tag safe)
  const targetTagNames = ['section', 'div', 'aside', 'dl', 'ul', 'ol', 'p', 'article'];
  const containerPattern = new RegExp(`<(${targetTagNames.join('|')})\\b([^>]*(?:id|class)=["'][^"']*(?:detail-sources|detail-glossary|sourcecopy|termblk|srclist|glossary|srcs\\b)[^"']*["'][^>]*)>`, 'gi');

  cursor = 0;
  result = '';
  let cMatch;

  while ((cMatch = containerPattern.exec(raw)) !== null) {
    const startIndex = cMatch.index;
    result += raw.slice(cursor, startIndex);

    const tagName = cMatch[1].toLowerCase();
    let depth = 1;
    let pos = containerPattern.lastIndex;
    const subPattern = new RegExp(`<\/?${tagName}\\b[^>]*>`, 'gi');
    subPattern.lastIndex = pos;

    let subMatch;
    let endIndex = raw.length;
    while ((subMatch = subPattern.exec(raw)) !== null) {
      if (subMatch[0].startsWith('</')) {
        depth--;
        if (depth === 0) {
          endIndex = subMatch.index + subMatch[0].length;
          break;
        }
      } else if (!subMatch[0].endsWith('/>')) {
        depth++;
      }
    }

    cursor = endIndex;
    containerPattern.lastIndex = cursor;
    result += ' ';
  }
  result += raw.slice(cursor);
  raw = result;

  // 3. Inline tip spans
  raw = raw.replace(/<span\s+class=["']tip["']>([\s\S]*?)<\/span>/gi, ' ');

  return raw;
}

function extractReadingText(html) {
  if (!html) return '';

  let raw = String(html);

  raw = raw
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<header\b[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<dialog\b[\s\S]*?<\/dialog>/gi, ' ')
    .replace(/<([a-z0-9]+)[^>]*\bhidden\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');

  const boilerplates = [
    /SNOWSHAGAL/gi,
    /MARKET RESEARCH/gi,
    /시장을 읽어주는 사이트/gi,
    /본 사이트의 리서치와 해설은 정보 제공을 목적으로 하며[^.]+투자자문[^.]+않습니다\.?/gi,
    /This site's research and commentary are for informational purposes only[^.]+investment advice[^.]*\.?/gi,
    /Scroll down for the report/gi,
    /Read report/gi,
    /리포트 보기/gi,
    /리포트 읽기/gi,
    /Tistory/gi
  ];
  for (const bp of boilerplates) raw = raw.replace(bp, ' ');

  raw = removeSourceGlossaryContainers(raw);

  return cleanInlineText(raw);
}

function calculateRawWeightedMinutes(html, lang = 'ko') {
  if (!html) return 1;
  const isEn = lang === 'en';

  let raw = String(html);

  raw = raw
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<header\b[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<dialog\b[\s\S]*?<\/dialog>/gi, ' ')
    .replace(/<([a-z0-9]+)[^>]*\bhidden\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');

  const boilerplates = [
    /SNOWSHAGAL/gi,
    /MARKET RESEARCH/gi,
    /시장을 읽어주는 사이트/gi,
    /본 사이트의 리서치와 해설은 정보 제공을 목적으로 하며[^.]+투자자문[^.]+않습니다\.?/gi,
    /This site's research and commentary are for informational purposes only[^.]+investment advice[^.]*\.?/gi,
    /Scroll down for the report/gi,
    /Read report/gi,
    /리포트 보기/gi,
    /리포트 읽기/gi,
    /Tistory/gi
  ];
  for (const bp of boilerplates) raw = raw.replace(bp, ' ');

  raw = removeSourceGlossaryContainers(raw);

  let narrativeText = '';
  let listText = '';
  let dataText = '';
  let headingText = '';
  let chartMetaText = '';

  // 3a. Headings / Labels (D: 30%)
  raw = raw.replace(/<(h[1-6]|legend)\b[^>]*>([\s\S]*?)<\/\1>/gi, (m, tag, inner) => {
    headingText += ' ' + cleanInlineText(inner);
    return ' ';
  });
  raw = raw.replace(/<(?:div|span|p)\b[^>]*class=["'][^"']*(?:slab|srcline|sec-hd|subhd|eyebrow|gnum|reader-head|cover-date|cover-brand|fsn|fdate|flow-title|keyflow-title|h1sub|section-split-title|section-subline)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|span|p)>/gi, (m, inner) => {
    headingText += ' ' + cleanInlineText(inner);
    return ' ';
  });

  // 3b. Captions / Chart Meta (E: 20%)
  raw = raw.replace(/<(figcaption|caption)\b[^>]*>([\s\S]*?)<\/\1>/gi, (m, tag, inner) => {
    chartMetaText += ' ' + cleanInlineText(inner);
    return ' ';
  });
  raw = raw.replace(/<(?:p|div|span)\b[^>]*class=["'][^"']*(?:cap|dcap|lcap|axis|legend|chart-meta|unit|note|basisnote|follow-note|svg-note|svg-time)[^"']*["'][^>]*>([\s\S]*?)<\/(?:p|div|span)>/gi, (m, inner) => {
    chartMetaText += ' ' + cleanInlineText(inner);
    return ' ';
  });

  // 3c. Tables & Data Grids / KPI cards / Timelines (C: 30%)
  raw = raw.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (m, inner) => {
    dataText += ' ' + cleanInlineText(inner);
    return ' ';
  });
  raw = raw.replace(/<(?:div|section|aside|ul|ol|dl)\b([^>]*(?:class|id)=["'][^"']*(?:sectorboard|sectorcol|kpi-grid|num-grid|stat-card|timeline-data|timeline-card|dash-item|today-item|bignum|flow-hub|keyflow-grid|keyflow-item|keyfocus-card|stat-chip|stat-row|erncards|grid\b|dtable|dwrap|fnums|krow|chips3|hchips|hidx|breadth-row|brh|brm|fih|fii|flow-card|overview-indicators|p1-overview|timeline|sply|schedule-timeline|ranks|segpane|probbar)[^"']*["'][^>]*)>([\s\S]*?)<\/(?:div|section|aside|ul|ol|dl)>/gi, (m, attrs, inner) => {
    dataText += ' ' + cleanInlineText(inner);
    return ' ';
  });

  // 3d. Lists (B: 80%)
  raw = raw.replace(/<(li|dd)\b[^>]*>([\s\S]*?)<\/\1>/gi, (m, tag, inner) => {
    listText += ' ' + cleanInlineText(inner);
    return ' ';
  });
  raw = raw.replace(/<(?:div|span|p)\b[^>]*class=["'][^"']*(?:ed-item|fitem|ed-list|flist)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|span|p)>/gi, (m, inner) => {
    listText += ' ' + cleanInlineText(inner);
    return ' ';
  });

  // 3e. Narrative Text (A: 100%)
  narrativeText = cleanInlineText(raw);

  const narrativeUnits = countUnits(narrativeText, isEn);
  const listUnits = countUnits(listText, isEn);
  const dataUnits = countUnits(dataText, isEn);
  const headingUnits = countUnits(headingText, isEn);
  const chartMetaUnits = countUnits(chartMetaText, isEn);

  const weightedEquivalent = (narrativeUnits * 1.0) +
                             (listUnits * 0.8) +
                             (dataUnits * 0.3) +
                             (headingUnits * 0.3) +
                             (chartMetaUnits * 0.2);

  const speed = isEn ? 220 : 600;
  return Math.max(1, Math.ceil(weightedEquivalent / speed));
}

function calculateLegacyReadingMinutes(html, lang = 'ko') {
  const readingText = extractReadingText(html);
  if (!readingText) return 1;
  const isEn = lang === 'en';
  if (isEn) {
    const words = readingText.split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.ceil(words / 220));
  } else {
    const nonWsChars = readingText.replace(/\s+/g, '').length;
    return Math.max(1, Math.ceil(nonWsChars / 500));
  }
}

function calculateReadingMinutes(html, lang = 'ko', type = 'daily') {
  const normalizedType = String(type || 'daily').toLowerCase();

  // 1. Daily, Weekly, Research: v2 Weighted with -5 min adjustment (min 3)
  if (normalizedType === 'daily' || normalizedType === 'weekly' || normalizedType === 'research') {
    const rawWeighted = calculateRawWeightedMinutes(html, lang);
    return Math.max(3, rawWeighted - 5);
  }

  // 2. Basics: v2 Weighted without -5 min adjustment (min 1)
  if (normalizedType === 'basics') {
    const rawWeighted = calculateRawWeightedMinutes(html, lang);
    return Math.max(1, rawWeighted);
  }

  // 3. Market, Notes: Explicitly excluded from Reading Time v2, preserving legacy calculation
  return calculateLegacyReadingMinutes(html, lang);
}

function validateEditableFields(form) {
  const type = String(form.get("type") || "");
  const reportDate = String(form.get("reportDate") || "");
  // No invisible formatting characters in a stored title (as at publish).
  const title = String(form.get("title") || "").replace(/[\u200B-\u200D\uFEFF\u2060]/g, "").trim();
  if (!TYPE_LABELS[type]) return { error: "지원하지 않는 카테고리입니다." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) return { error: "리포트 날짜를 확인해 주세요." };
  if (!title) return { error: "제목을 입력해 주세요." };

  let tagsProvided = false;
  let tags = [];
  if (form.has("tags")) {
    tagsProvided = true;
    const rawInputTags = form.getAll('tags').length > 1 ? form.getAll('tags') : form.get('tags');
    let rawTags = [];
    if (Array.isArray(rawInputTags)) rawTags = rawInputTags;
    else if (typeof rawInputTags === 'string') rawTags = rawInputTags.split(/[,\s]+/).map(t => t.trim()).filter(Boolean);
    const normalized = Array.from(new Set(rawTags.map(t => String(t).trim().toLowerCase()))).filter(Boolean);
    if (normalized.length > MAX_POST_TAGS) {
      return { error: `태그는 최대 ${MAX_POST_TAGS}개까지만 지정할 수 있습니다.`, errorCode: "BAD_TAGS" };
    }
    tags = normalized;
  }

  return {
    type,
    reportDate,
    title,
    subtitle: String(form.get("subtitle") || "").replace(/[\u200B-\u200D\uFEFF\u2060]/g, "").trim(),
    description: String(form.get("description") || "").trim(),
    summaryProvided: form.has("summary"),
    summary: globalThis.REPORT_METADATA.normalizeMetadataText(form.get("summary")).slice(0, 500).trim(),
    seoTitleProvided: form.has("seoTitle"),
    seoTitle: globalThis.REPORT_METADATA.seoTitleText(form.get("seoTitle")),
    tagsProvided,
    tags,
    takeawayProvided: form.has("takeaway"),
    takeaway: String(form.get("takeaway") || "").replace(/\s+/g, " ").trim().slice(0, MAX_TAKEAWAY_LENGTH),
  };
}

export async function onRequestPost(context) {
  const { request, env } = context;

  const auth = await requireAdminMutation(request, env);
  if (!auth.ok) {
    return reply({ ok: false, error: auth.error, message: auth.message }, auth.status);
  }

  if (!isHumanAdminHost(request, { allowPreview: false })) {
    return reply({ ok: false, error: "PREVIEW_READ_ONLY", message: "Preview와 로컬 환경에서는 게시물을 변경할 수 없습니다." }, 403);
  }
  if (!env.GITHUB_TOKEN) {
    return reply({ ok: false, error: "SERVER_NOT_CONFIGURED", message: "관리자 환경 변수가 설정되지 않았습니다." }, 503);
  }

  if (publicationRunnerEnabled(env)) {
    return enqueuePublication(request, env, auth.user.id, 'manage', async () => (await currentRef(env.GITHUB_TOKEN)).object.sha);
  }
  const priorJob = await replayPublication(request, env, auth.user.id, 'manage');
  if (priorJob) return priorJob;

  let form;
  try {
    form = await request.formData();
  } catch {
    return reply({ ok: false, error: "INVALID_FORM", message: "요청 형식을 확인해 주세요." }, 400);
  }

  return runManagement(form, env);
}

export async function runManagement(form, env, runner) {
  const action = String(form.get("action") || "");
  const id = String(form.get("id") || "");
  if (!new Set(["update", "delete"]).has(action)) {
    return reply({ ok: false, error: "INVALID_ACTION", message: "지원하지 않는 작업입니다." }, 400);
  }
  if (!id) return reply({ ok: false, error: "INVALID_ID", message: "게시물 ID가 필요합니다." }, 400);

  let editFields = null;
  let replacementHtml = null;
  let coverFile = null;
  let coverAction = "keep";
  let shareImageFile = null;
  let shareImageAction = "keep";

  if (action === "update") {
    editFields = validateEditableFields(form);
    if (editFields.error) return reply({ ok: false, error: editFields.errorCode || "INVALID_INPUT", message: editFields.error }, 400);

    const file = form.get("file");
    if (isFile(file) && file.size > 0) {
      if (file.size > MAX_FILE_BYTES) return reply({ ok: false, error: "FILE_TOO_LARGE", message: "HTML 파일은 5MB 이하여야 합니다." }, 413);
      const uploaded = await file.text();
      if (!isStandaloneHtml(uploaded)) {
        return reply({ ok: false, error: "INVALID_HTML", message: "독립 실행형 HTML 파일인지 확인해 주세요." }, 400);
      }
      replacementHtml = frameReportUpload(uploaded);
      if (replacementHtml === null) return reply({ ok: false, error: "INVALID_HTML", message: "HTML head의 요소에 닫는 태그가 필요합니다." }, 400);
      // Replacing a report writes the same kind of file to the same place, so
      // it is held to the same rule as publishing one.
      const lateCoverStyle = findLateCoverStyle(replacementHtml);
      if (lateCoverStyle) {
        return reply({ ok: false, error: "LATE_COVER_STYLE", message: lateCoverStyleMessage(lateCoverStyle), detail: lateCoverStyle }, 400);
      }
    }

    coverAction = String(form.get("coverAction") || "keep");
    if (!new Set(["keep", "replace", "remove"]).has(coverAction)) {
      return reply({ ok: false, error: "INVALID_COVER_ACTION", message: "커버 처리 방식을 확인해 주세요." }, 400);
    }
    const candidate = form.get("cover");
    if (isFile(candidate) && candidate.size > 0) coverFile = candidate;
    if (coverAction === "replace") {
      const extension = coverExtension(coverFile);
      if (!coverFile || !extension) return reply({ ok: false, error: "INVALID_COVER", message: "JPG, PNG 또는 WebP 커버를 선택해 주세요." }, 400);
      if (coverFile.size > MAX_COVER_BYTES) return reply({ ok: false, error: "COVER_TOO_LARGE", message: "커버 이미지는 4MB 이하여야 합니다." }, 413);
    } else if (coverFile) {
      return reply({ ok: false, error: "UNEXPECTED_COVER", message: "커버 교체를 선택한 경우에만 이미지를 첨부할 수 있습니다." }, 400);
    }

    // keep: leave the share image as it is; replace: store the image the
    // editor chose; auto: drop a chosen image and go back to the card the
    // cover makes.
    shareImageAction = String(form.get("shareImageAction") || "keep");
    if (!new Set(["keep", "replace", "auto"]).has(shareImageAction)) {
      return reply({ ok: false, error: "INVALID_SHARE_IMAGE_ACTION", message: "공유 이미지 처리 방식을 확인해 주세요." }, 400);
    }
    const shareCandidate = form.get("shareImage");
    if (isFile(shareCandidate) && shareCandidate.size > 0) shareImageFile = shareCandidate;
    if (shareImageAction === "replace") {
      const problem = await customShareCardProblem(shareImageFile, MAX_COVER_BYTES);
      if (problem) return reply({ ok: false, error: "BAD_SHARE_IMAGE", message: problem }, 400);
    } else if (shareImageFile) {
      return reply({ ok: false, error: "UNEXPECTED_SHARE_IMAGE", message: "공유 이미지 교체를 선택한 경우에만 이미지를 첨부할 수 있습니다." }, 400);
    }
  }

  try {
    const ref = await currentRef(env.GITHUB_TOKEN);
    const baseSha = ref.object.sha;
    const readText = path => runner?.readText ? runner.readText(path, baseSha) : readRepoText(env.GITHUB_TOKEN, path, baseSha);
    let parentCommit, postsText, tagsText;
    try {
      [parentCommit, postsText, tagsText] = await Promise.all([
        gh(env.GITHUB_TOKEN, `/git/commits/${baseSha}`),
        readText("data/posts.json"),
        readText("data/tags.json")
      ]);
    } catch (err) {
      return reply({
        ok: false,
        error: "SEARCH_INDEX_READ_FAILED",
        message: `저장소 데이터 또는 검색 인덱스를 읽는 중 오류가 발생했습니다: ${err.message}`
      }, 500);
    }

    const posts = JSON.parse(postsText);
    if (action === 'delete') {
      const target = posts.find(post => post.id === id);
      if (!target) return reply({ ok: false, error: 'POST_NOT_FOUND', message: '게시물을 찾을 수 없습니다.' }, 404);
      if (!isManagedPath(target.href, 'reports') || [target.coverImage, target.coverThumbnail, target.shareCardImage]
        .some(path => path && !isManagedPath(path, 'covers'))) {
        return reply({ ok: false, error: 'UNSAFE_REPORT_PATH', message: '안전하지 않은 게시물 경로는 변경할 수 없습니다.' }, 400);
      }
      if (runner && !(await runner.checkEdit(baseSha, target, []))) {
        return reply({ ok: false, error: 'POST_CHANGED', message: '접수 후 게시물이 변경됐습니다. 새로고침 후 확인하세요.' }, 409);
      }
      if (String(form.get('confirmTitle') || '') !== target.title) {
        return reply({ ok: false, error: 'DELETE_CONFIRMATION_MISMATCH', message: '삭제 확인 제목이 현재 게시물 제목과 일치하지 않습니다.' }, 400);
      }
      const paths = [target.href, target.coverImage, target.coverThumbnail, target.shareCardImage].filter(Boolean);
      if (target.coverImage && !target.coverThumbnail) {
        const implicitThumbnail = target.coverImage.replace(/\.[a-z0-9]+$/i, '-450.webp');
        if (implicitThumbnail !== target.coverImage && await repoFileExists(env.GITHUB_TOKEN, implicitThumbnail, baseSha)) {
          paths.push(implicitThumbnail);
        }
      }
      return reply({ ok: false, error: 'DELETION_APPROVAL_REQUIRED',
        message: '원문 삭제는 저장소 소유자의 별도 승인이 필요합니다. 게시물은 삭제되지 않았습니다.',
        review: { baseSha, id, paths: [...new Set(paths)] } }, 409);
    }
    let searchIndex;
    let shardManifest;
    try {
      const loaded = await readPublicationSearch(readText, posts, runner);
      searchIndex = loaded.entries;
      shardManifest = loaded.manifest;
    } catch (err) {
      return reply({
        ok: false,
        error: "SEARCH_INDEX_READ_FAILED",
        message: `검색 인덱스 JSON 파싱에 실패했습니다: ${err.message}`
      }, 500);
    }

    let tagRegistry;
    try {
      tagRegistry = JSON.parse(tagsText);
    } catch (err) {
      return reply({
        ok: false,
        error: "TAGS_READ_FAILED",
        message: `태그 레지스트리 JSON 파싱에 실패했습니다: ${err.message}`
      }, 500);
    }

    if (action === "update" && editFields.tagsProvided) {
      const tagRes = parseAndValidateTags(editFields.tags, [], tagRegistry, { max: MAX_POST_TAGS });
      if (tagRes.error) {
        return reply({ ok: false, error: "BAD_TAGS", message: tagRes.error }, 400);
      }
      editFields.tags = tagRes.tags;
    }

    if (!hasMatchingUniqueIds(posts, searchIndex)) {
      return reply({
        ok: false,
        error: "SEARCH_INDEX_INTEGRITY_FAILED",
        message: "기존 게시물과 검색 인덱스의 ID 목록이 일치하지 않거나 중복 ID가 존재합니다."
      }, 500);
    }

    const postIndex = posts.findIndex((post) => post.id === id);
    if (postIndex < 0) return reply({ ok: false, error: "POST_NOT_FOUND", message: "게시물을 찾을 수 없습니다." }, 404);
    const existing = posts[postIndex];
    if (runner && !(await runner.checkEdit(baseSha, existing,
      editFields?.tagsProvided ? translationPartners(posts, existing) : []))) {
      return reply({ ok: false, error: "POST_CHANGED", message: "접수 후 게시물이 변경됐습니다. 새로고침 후 확인하세요." }, 409);
    }
    const snapshot = { entries: searchIndex.slice(), posts: posts.slice() };

    const searchIdx = searchIndex.findIndex((item) => item && item.id === id);
    if (searchIdx < 0) {
      return reply({
        ok: false,
        error: "SEARCH_INDEX_INTEGRITY_FAILED",
        message: "검색 인덱스에서 해당 게시물 ID를 찾을 수 없습니다."
      }, 500);
    }

    if (!isManagedPath(existing.href, "reports")) {
      return reply({ ok: false, error: "UNSAFE_REPORT_PATH", message: "안전하지 않은 리포트 경로는 변경할 수 없습니다." }, 400);
    }
    if (existing.coverImage && !isManagedPath(existing.coverImage, "covers")) {
      return reply({ ok: false, error: "UNSAFE_COVER_PATH", message: "안전하지 않은 커버 경로는 변경할 수 없습니다." }, 400);
    }
    const entries = [];
    const changedSearchIds = [id];
    let commitMessage;
    let resultPost = null;
    let resultPairedTitles = [];
    let linkWarnings = [];

    {
      const updated = {
        ...existing,
        type: editFields.type,
        typeLabel: typeLabel(editFields.type, postLanguage(existing)),
        date: editFields.reportDate,
        reportDate: editFields.reportDate,
        title: editFields.title,
        subtitle: editFields.subtitle,
        description: managedDescription(editFields.description, existing.description),
        updatedAt: new Date().toISOString(),
      };
      // Keep the reviewed links across metadata-only edits. An HTML upload
      // may change editorial intent even if its link URLs look identical.
      delete updated.reportLinkReviewAt;
      if (replacementHtml === null && hasActiveLinkReview(existing)) {
        updated.reportLinkReviewAt = updated.updatedAt;
      }
      if (editFields.summaryProvided) {
        if (editFields.summary) updated.summary = editFields.summary;
        else delete updated.summary;
      }

      // Only a category that takes a search title keeps one: a post moved to
      // Daily or Weekly gets the dated title with the close instead.
      if (!globalThis.REPORT_METADATA.acceptsSeoTitle(editFields.type)) {
        delete updated.seoTitle;
      } else if (editFields.seoTitleProvided) {
        if (editFields.seoTitle) updated.seoTitle = editFields.seoTitle;
        else delete updated.seoTitle;
      }

      if (editFields.type === 'daily') {
        if (editFields.takeawayProvided) {
          if (editFields.takeaway) updated.takeaway = editFields.takeaway;
          else delete updated.takeaway;
        } else if (existing.takeaway) {
          updated.takeaway = existing.takeaway;
        }
      } else {
        delete updated.takeaway;
      }

      if (editFields.tagsProvided) {
        updated.tags = editFields.tags;
      }

      if (replacementHtml !== null) {
        entries.push({ path: existing.href, mode: "100644", type: "blob", content: replacementHtml });
        updated.readingMinutes = calculateReadingMinutes(replacementHtml, postLanguage(existing), existing.type);
        if (postLanguage(existing) === 'en') {
          try { linkWarnings = reportLinkDiagnostics(replacementHtml, updated, posts); } catch (_) {}
        }
      }

      const cardPath = `${SOCIAL_REPORT_CARD_DIR}/${existing.id}.jpg`;
      const composedCard = form.get("shareCard");
      const usableComposedCard = composedCard && typeof composedCard.arrayBuffer === "function" && Number(composedCard.size || 0) > 0;
      if (shareImageAction !== "keep" && !/^[A-Za-z0-9._-]+$/.test(existing.id)) {
        return reply({ ok: false, error: "UNSAFE_POST_ID", message: "안전하지 않은 게시물 ID에는 공유 이미지를 저장할 수 없습니다." }, 400);
      }
      if (shareImageAction === "replace") {
        const shareBlob = await gh(env.GITHUB_TOKEN, "/git/blobs", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ content: encodeBase64(await shareImageFile.arrayBuffer()), encoding: "base64" }),
        });
        entries.push({ path: cardPath, mode: "100644", type: "blob", sha: shareBlob.sha });
        updated.shareCardImage = cardPath;
        updated.shareCardSource = "custom";
      } else if (shareImageAction === "auto" && existing.shareCardSource === "custom") {
        delete updated.shareCardSource;
        // With the cover unchanged, the card is recomposed in the browser from
        // the cover the post already has; a cover being replaced or removed
        // decides the card below, as it does for any composed card.
        if (coverAction === "keep") {
          if (existing.coverImage && usableComposedCard) {
            const cardBlob = await gh(env.GITHUB_TOKEN, "/git/blobs", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ content: encodeBase64(await composedCard.arrayBuffer()), encoding: "base64" }),
            });
            entries.push({ path: cardPath, mode: "100644", type: "blob", sha: cardBlob.sha });
            updated.shareCardImage = cardPath;
          } else {
            if (existing.shareCardImage) entries.push(deletedEntry(existing.shareCardImage));
            delete updated.shareCardImage;
          }
        }
      }
      // A chosen share image does not depict the cover, so replacing or
      // removing the cover leaves it where it is.
      const keepsChosenCard = updated.shareCardSource === "custom";

      if (coverAction === "remove") {
        if (existing.coverImage) {
          entries.push(deletedEntry(existing.coverImage));
          // The thumbnail beside it goes the same way, when there is one.
          const thumbnail = existing.coverImage.replace(/\.[a-z0-9]+$/i, "-450.webp");
          if (await repoFileExists(env.GITHUB_TOKEN, thumbnail, baseSha)) entries.push(deletedEntry(thumbnail));
        }
        // Nothing to compose a card from any more, so the report falls back to
        // the brand card and the stale card is removed rather than orphaned.
        if (!keepsChosenCard) {
          if (existing.shareCardImage) entries.push(deletedEntry(existing.shareCardImage));
          delete updated.shareCardImage;
        }
        delete updated.coverImage;
        delete updated.coverThumbnail;
      } else if (coverAction === "replace") {
        if (!/^[A-Za-z0-9._-]+$/.test(existing.id)) {
          return reply({ ok: false, error: "UNSAFE_POST_ID", message: "안전하지 않은 게시물 ID에는 커버를 저장할 수 없습니다." }, 400);
        }
        const nextCoverPath = `covers/${existing.id}.${coverExtension(coverFile)}`;
        if (existing.coverImage && existing.coverImage !== nextCoverPath) entries.push(deletedEntry(existing.coverImage));
        const blob = await gh(env.GITHUB_TOKEN, "/git/blobs", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ content: encodeBase64(await coverFile.arrayBuffer()), encoding: "base64" }),
        });
        entries.push({ path: nextCoverPath, mode: "100644", type: "blob", sha: blob.sha });
        updated.coverImage = nextCoverPath;

        // Recomposed in the browser from the replacement cover. If that failed
        // the previous card is deleted rather than left beside artwork it no
        // longer depicts; the report falls back to the brand card.
        if (!keepsChosenCard) {
          if (usableComposedCard) {
            const cardBlob = await gh(env.GITHUB_TOKEN, "/git/blobs", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ content: encodeBase64(await composedCard.arrayBuffer()), encoding: "base64" }),
            });
            entries.push({ path: cardPath, mode: "100644", type: "blob", sha: cardBlob.sha });
            updated.shareCardImage = cardPath;
          } else {
            if (existing.shareCardImage) entries.push(deletedEntry(existing.shareCardImage));
            delete updated.shareCardImage;
          }
        }

        // The homepage thumbnail is derived from the cover's name, so a new
        // cover needs a new one beside it. When the browser could not make
        // it, any old thumbnail is removed rather than left showing the
        // artwork the cover no longer has; the cards then use the original.
        const thumbnailFile = form.get("coverThumbnail");
        const nextThumbnailPath = nextCoverPath.replace(/\.[a-z0-9]+$/i, "-450.webp");
        const usableThumbnail = thumbnailFile && typeof thumbnailFile.arrayBuffer === "function"
          && Number(thumbnailFile.size || 0) > 0 && Number(thumbnailFile.size || 0) <= MAX_COVER_BYTES
          && String(thumbnailFile.type || "").toLowerCase() === "image/webp";
        if (usableThumbnail) {
          // Same name whatever the cover's extension, so this overwrites any
          // thumbnail the previous cover had.
          const thumbnailBlob = await gh(env.GITHUB_TOKEN, "/git/blobs", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ content: encodeBase64(await thumbnailFile.arrayBuffer()), encoding: "base64" }),
          });
          entries.push({ path: nextThumbnailPath, mode: "100644", type: "blob", sha: thumbnailBlob.sha });
          updated.coverThumbnail = nextThumbnailPath;
        } else {
          // No thumbnail for the new cover: the metadata says so, so the cards
          // use the original, and any old thumbnail beside the previous cover
          // is removed rather than left depicting artwork that is gone.
          delete updated.coverThumbnail;
          if (await repoFileExists(env.GITHUB_TOKEN, nextThumbnailPath, baseSha)) {
            entries.push(deletedEntry(nextThumbnailPath));
          }
        }
      }

      posts[postIndex] = updated;

      searchIndex[searchIdx] = {
        ...searchIndex[searchIdx],
        category: updated.type,
        typeLabel: updated.typeLabel,
        title: updated.title,
        subtitle: updated.subtitle,
        date: updated.reportDate,
        summary: updated.summary || updated.description,
        tags: Array.isArray(updated.tags) ? updated.tags : [],
        readingMinutes: typeof updated.readingMinutes === 'number' ? updated.readingMinutes : 1,
        coverImage: updated.coverImage ? `/${updated.coverImage.replace(/^\/+/, '')}` : '',
        ...(replacementHtml !== null ? { bodyText: extractSearchText(replacementHtml), glossaryTerms: extractGlossaryTerms(replacementHtml) } : {})
      };

      // A translation pair carries one tag list: the other-language post takes
      // the saved tags, in the same order, in this same commit.
      const pairedTitles = [];
      if (editFields.tagsProvided) {
        for (const partner of translationPartners(posts, updated)) {
          if (JSON.stringify(partner.tags || []) === JSON.stringify(updated.tags)) continue;
          const partnerIndex = posts.findIndex((post) => post.id === partner.id);
          const partnerSearchIdx = searchIndex.findIndex((item) => item && item.id === partner.id);
          if (partnerIndex < 0 || partnerSearchIdx < 0) continue;
          posts[partnerIndex] = { ...partner, tags: [...updated.tags] };
          searchIndex[partnerSearchIdx] = { ...searchIndex[partnerSearchIdx], tags: [...updated.tags] };
          changedSearchIds.push(partner.id);
          pairedTitles.push(partner.title);
        }
      }

      if (!hasMatchingUniqueIds(posts, searchIndex)) {
        return reply({
          ok: false,
          error: "SEARCH_INDEX_INTEGRITY_FAILED",
          message: "수정 후 데이터 정합성 검증에 실패했습니다."
        }, 500);
      }

      commitMessage = pairedTitles.length
        ? `Update ${updated.title} (tags also on ${pairedTitles.join(', ')})`
        : `Update ${updated.title}`;
      resultPost = updated;
      resultPairedTitles = pairedTitles;
    }

    const sorted = sortPosts(posts);
    entries.push(...metadataEntries(sorted), ...await searchPublicationEntries(searchIndex, sorted, shardManifest, changedSearchIds, snapshot));
    const commit = await createCommit(env.GITHUB_TOKEN, baseSha, parentCommit.tree.sha, entries, commitMessage);
    const result = { ok: true, action, post: resultPost, pairedTagUpdates: resultPairedTitles,
      publicationKind: replacementHtml === null ? 'metadata' : 'editorial-correction',
      commit: commit.sha, apiVersion: API_VERSION, ...(linkWarnings.length ? { linkWarnings } : {}) };
    if (runner) await runner.recordCandidate(baseSha, commit.sha, result);
    if (!(await updateRef(env.GITHUB_TOKEN, baseSha, commit.sha))) {
      return reply({ ok: false, error: "REPOSITORY_CHANGED", message: "저장소가 변경되었습니다. 새로고침 후 다시 시도하세요." }, 409);
    }

    return reply(result);
  } catch (error) {
    if (!runner) console.error("post management failed", { status: error?.status, message: error?.message });
    if (error?.status === 409 || error?.status === 422) {
      return reply({ ok: false, error: "REPOSITORY_CHANGED", message: "저장소가 변경되었습니다. 새로고침 후 다시 시도하세요." }, 409);
    }
    return reply({ ok: false, error: "MANAGE_FAILED", message: "게시물 처리에 실패했습니다." }, 500);
  }
}
