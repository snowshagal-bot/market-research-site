import fs from 'node:fs';
import path from 'node:path';
import { STATIC_PUBLIC_PAGES } from './static-public-pages.mjs';
import { editorialHeader, sectionTabs } from './editorial-header.mjs';
import '../assets/market-ui.js';

export function syncEditorialHeaders(root) {
  for (const { file, lang } of STATIC_PUBLIC_PAGES) {
    const location = '/'+file.replace(/index\.html$/, '');
    const full = path.join(root, file);
    const text = fs.readFileSync(full, 'utf8');
    const headerPattern = /<header class="site-header(?: editorial-header)?">[\s\S]*?<\/header>/;
    if (!headerPattern.test(text)) throw new Error('Missing public header in '+file);
    let updated = text.replace(headerPattern, () => {
      const header = editorialHeader(lang, location);
      // The error page has no English copy of itself to switch to.
      return file === '404.html' ? header.replace('/en/404.html', '/en/') : header;
    });
    if (!updated.includes('/assets/editorial-shell.css')) {
      updated = updated.replace('</head>', '<link rel="stylesheet" href="/assets/editorial-shell.css">\n</head>');
    }
    if (/^(en\/)?(?:market|disclosures|calendar|basics\/glossary)\/index\.html$/.test(file) && !updated.includes('/assets/market-ui.css')) {
      updated = updated.replace('</head>', '<link rel="stylesheet" href="/assets/market-ui.css">\n</head>');
    }
    const section = /^(?:en\/)?(market|disclosures|calendar|basics\/glossary)\/index\.html$/.exec(file)?.[1];
    if (section) {
      const nav = section === 'basics/glossary' ? sectionTabs('basics', lang, 'glossary')
        : globalThis.MARKET_UI.navigation(lang, section === 'market' ? 'today' : section);
      const navPattern = /<nav class="(?:market-section-nav|section-tabs)[^>]*>[\s\S]*?<\/nav>/;
      updated = navPattern.test(updated) ? updated.replace(navPattern, () => nav)
        : updated.replace(/<main\b/, () => nav + '\n<main');
    }
    if (section === 'market' && !updated.includes('/assets/market-ui.js')) {
      updated = updated.replace('<script src="/assets/market-close.js', '<script src="/assets/market-ui.js"></script>\n<script src="/assets/market-close.js');
    }
    if (!updated.includes('editorial-shell-page')) {
      updated = updated.replace(/<body class="([^"]*)"/, '<body class="$1 editorial-shell-page"');
    }
    if (text !== updated) fs.writeFileSync(full, updated, 'utf8');
  }
}
