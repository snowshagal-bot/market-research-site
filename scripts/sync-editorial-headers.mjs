import fs from 'node:fs';
import path from 'node:path';
import { STATIC_PUBLIC_PAGES } from './static-public-pages.mjs';
import { editorialHeader } from './editorial-header.mjs';

export function syncEditorialHeaders(root) {
  for (const { file, lang } of STATIC_PUBLIC_PAGES) {
    if (file === '404.html') continue;
    const location = '/'+file.replace(/index\.html$/, '');
    const full = path.join(root, file);
    const text = fs.readFileSync(full, 'utf8');
    const headerPattern = /<header class="site-header(?: editorial-header)?">[\s\S]*?<\/header>/;
    if (!headerPattern.test(text)) throw new Error('Missing public header in '+file);
    let updated = text.replace(headerPattern, () => editorialHeader(lang, location));
    if (!updated.includes('/assets/editorial-shell.css')) {
      updated = updated.replace('</head>', '<link rel="stylesheet" href="/assets/editorial-shell.css">\n</head>');
    }
    if (!updated.includes('editorial-shell-page')) {
      updated = updated.replace(/<body class="([^"]*)"/, '<body class="$1 editorial-shell-page"');
    }
    if (text !== updated) fs.writeFileSync(full, updated, 'utf8');
  }
}
