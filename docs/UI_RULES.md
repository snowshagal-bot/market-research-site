# UI and responsive rules

Updated: 2026-08-24

## Design direction

The site should feel modern, restrained, and editorial rather than flashy. It is a research archive first.

Light mode uses a soft cream/off-white background rather than pure white to reduce eye fatigue and visually harmonize with many report backgrounds. Dark mode is supported. Do not copy report background colors exactly; the site shell should remain visually distinct.

Avoid decorative complexity that competes with the reports themselves. The page should not look empty, but visual hierarchy should come from spacing, typography, borders, subtle surfaces, and state changes rather than strong gradients or excessive animation.

## Responsive policy

Mobile First is the priority because many readers will arrive from phones, but every UI change must be checked on desktop as well.

Baseline checks:

- mobile: approximately 360–430px wide Android Chrome
- desktop: 1280px or wider browser
- no horizontal page scrolling unless a deliberately scrollable control requires it
- fixed/sticky UI must not cover report content
- tap targets must remain usable on touch screens
- desktop-only interactions such as hover must degrade safely on mobile
- links and interactive report elements should show an appropriate pointer cursor on desktop

If a change is made specifically to mobile, test desktop before marking it complete. If a change is made specifically to desktop, test mobile before marking it complete.

## Navigation

Language navigation:

- Korean remains the first-visit default at `/`; English uses `/en/` without browser-language redirects. After an explicit English choice, only a later `/` visit may restore `/en/` (preserving `?category=`); explicit About and report URLs never redirect from saved preference.
- the header shows one small text link to the other language (`EN` on the Korean pages, `KO` on the English pages) beside the theme toggle, on PC and on phones;
- the phone More sheet repeats it as its last item (`English` / `한국어`);
- no flag icons;
- explicit homepage language switches preserve the current `?category=` value, and About switches between `/about/` and `/en/about/`;
- the active locale is clear but visually secondary to report navigation.

Header labels:

- The header has five menus on one line: Market, Insights, Research, Basics, Daily & Weekly (KO 마켓 · 인사이트 · 리서치 · 입문 · 데일리·위클리). The owl and wordmark link home; there is no separate Home link on PC. Market, Basics and Daily & Weekly open a panel on hover or keyboard focus. The Market panel lists the six data screens with an icon, a name and a short description: Market overview, Investor flows, Close archive, Sectors & themes, Disclosures, Economic calendar. No emoji.
- The menus use the short names on PC and on phones. Category page headings, the footer, the archive filter, admin and report titles keep the `assets/locale.js` category labels word for word (KO `시장 입문`, not `시장 입문서`). `tests/category-naming.test.mjs` enforces both.
- Items that left the PC header: About and Research Tools are in the footer and the phone More sheet; Home is the logo. No address was removed.
- The phone bottom bar holds five tabs in this order: Home, Market, Insights, Basics, More (KO 홈 · 마켓 · 인사이트 · 입문 · 더보기), each with an icon and a label on one line. More opens a sheet above the bar with three groups: reports (Research, Daily, Weekly, Find a report), Basics resources (Glossary, Data guides) and My Library, Research Tools, About and the language switch. The sheet closes on a tap outside it. The bar is hidden while a dialog is open.
- From 761px to 1000px the menus take a second header row (English: up to 1100px, because its menu names are longer). Both rules start at 761px: below that the menus are hidden and the header bar never wraps, so the phone header is one 56px row in both languages. The header must look the same on every page: page stylesheets such as `assets/market-close.css` carry no header rules of their own. `scripts/editorial-header.mjs` generates the header for every public page; `404.html` carries a hand-kept copy made with the same function. The home data band reads the same six Market screens from `assets/home-editorial.js` (`tests/home-editorial.test.mjs` checks the two lists agree).
- Keep the owl asset's original colors in both themes. The Georgia wordmark uses the existing light and dark ink colors. The only tagline is `종목 추천 대신, 시장을 읽는 법` (EN `Not stock picks. How to read the market.`), small, under the wordmark. On a narrow phone the English tagline folds onto two lines between its two sentences; it never pushes the header buttons off screen.
- Check KO and EN in both themes from 320px through 1920px. Research Tools and reports retain their compact headers. The report bar stays 52px high to match its reserved space.

Home front page (2026-12-27):

- PC (1100px and wider) shows three columns in the first screen, inside the same 1180px content width as the rest of the site: today's market (today's takeaway, five figures, the link to Market), the featured reports, and the latest reports by category. Below 1100px the three stack in that order; the market figures sit five across on tablets and as two large plus three small on phones. PC is its own layout, not a widened phone layout. From 1100px to 1240px the English data band sizes each column to its own name, because six equal columns are narrower than the longest English names.
- Today's market keeps KOSPI, KOSDAQ, USD/KRW, US 10Y and Gold, each linking to its own history page, and one text link to Market (brown, no filled button). Up is red and down is blue in both themes. A move that rounds to zero at the shown precision (`0bp`, `0.00%`, `0.0원`) has no arrow and uses the muted text color. The Korean page labels the figures in Korean (코스피, 코스닥, 원/달러, 미국 10년물, 금).
- Today's takeaway comes first in the market column, above the figures. The heading names the KRX close once (`TODAY · DEC 24 · 종가`), and a row at that same date and close shows no basis line. A row with any other date or basis (the 15:30 USD/KRW rate, a US close of another day, an intraday value) keeps its own line. When the KRX is closed today or the close is stale, the heading is worded differently and every row keeps its own line. On PC each figure is one row: name, value, move.
- Keep the first screen light (2026-12-27 density pass). No rule between the five figures or between the latest reports; rules stay only under the column headings and the takeaway. PC shows four latest reports per tab and a four-line summary on a featured slide; the numbered index shows numbers only, with each report's title as the button's accessible name. On phones a featured slide reads category, title, cover, summary, and the title and summary together take five lines. The archive list below takes the full width; the category index that used to sit beside it is gone, because the front page already has one.
- Featured reports are five: the newest four Investment Insights and the newest one Research report, newest first (the other kind fills in when one is short). The owner can keep one report first for a set number of days: `PINNED_FEATURED` in `assets/home-editorial.js` names it by its Korean post id (the English edition follows through its `translationGroup`) and an end time; until then it leads in both languages and the row stays five, and from then on the ordinary order returns by itself, with nothing to undo. The server judges this at its request time. Research NO.19 (the 2026 year-end review) leads through 2027-01-06 KST. They move only by the arrows, the numbered index, a swipe or a drag. Nothing advances on a timer; `tests/home-v2.test.mjs` forbids timers in the renderer.
- A featured title always occupies the same box: two lines on PC, three on phones. A two-sentence title puts one sentence on each line. A long title steps down in size (to 79% at most) before it is cut with an ellipsis. Do not let title length change the height of a slide.
- Latest reports are tabs in the order Research, Insights, Basics, Daily, five reports each (PC shows the first four), with Basics open first. A featured report is not repeated in its tab. The latest Weekly and the category index sit below the Market data band.
- Headline type on the home is MaruBuri Bold (Korean) and Source Serif 4 (English), self-hosted in `assets/fonts/` under the SIL Open Font License and used only for the featured titles, today's takeaway and the Weekly title. Body text, menus and figures keep the site font. The English page never requests the Korean file.
- The home must read as a research publication with its own view, not a brokerage app or a quote board: one plain ledger of five figures, no tickers, no colored tiles, no badges.

Homepage public categories:

- 데일리
- 위클리
- 리서치
- 투자 인사이트
- 시장 입문
- 소개

Internal category values are `daily`, `weekly`, `research`, `note`, `basics`. Public labels are the category labels in `assets/locale.js` (KO `투자 인사이트` / `시장 입문`, EN `Investment Insights` / `Market Basics`); the static HTML repeats them literally and `tests/category-naming.test.mjs` keeps the two in step. Market Basics is a core category; Investment Insights remains a secondary category and is not removed. `소개` links to `/about/` and is a secondary site page rather than a report category.

Report pages use a fixed shared top bar:

`← 홈 | 데일리 | 위클리 | 리서치 | 투자 인사이트 | 시장 입문 | 소개`

The current category should have a clear but restrained active state. The report navigation is injected outside the original report design and must remain visually stable regardless of report-specific CSS.

English report pages use the same isolated top bar with English category and comment copy. Their KO/EN switch should prefer a matching `translationGroup` report and fall back to the selected locale homepage when no counterpart exists.

## Snowshagal homepage hero

The homepage opens with the Snowshagal brand rather than a rotating post or a generic research-archive title.

- keep `SNOWSHAGAL` visually primary and treat `MARKET RESEARCH` as a small descriptor;
- preserve the Korean headline `하루의 움직임에서, 다음 흐름까지.`; supporting copy describes connecting prices, flows, rates and currencies, with matching English copy;
- use the owner-approved research-desk watercolor (`snowshagal-research-desk.webp`) once in the brand hero, with ivory negative space, printed research charts and an annotating hand; no repeated watercolor decoration in the data or report sections;
- avoid photorealistic winter/travel imagery and avoid decorative red/blue finance colors outside actual data;
- on desktop, keep the copy readable on the left and let the illustration breathe across the right side;
- at 320–480px, show the headline and supporting copy first, then continue the artwork below as a deliberate mobile composition rather than a scaled desktop spread;
- keep Daily / Weekly / Investment Insights / Research as concise hero entry points, while Market Basics remains in the main navigation and archive;
- the second hero slide shows the newest same-locale report in each of those four categories with its real cover thumbnail and a direct reading link; the latest-reports grid follows the same four-category selection;
- do not repeat the removed Daily/reading-guide editorial block between the market strip and latest reports;
- the latest report cards must continue to render from localized post data and may use the existing optional `coverImage` or a restrained CSS fallback;
- card and preview copy (HOME latest cards, Latest Research slide, category featured cards and archive rows, calendar preview, Related Reading) is the editorial blurb from `assets/locale.js` `editorialBlurb()`: `summary`, else `description`, else nothing. `subtitle` and the Daily `takeaway` never stand in for it, and without a blurb the element is left out rather than rendered empty or filled with a category sentence;
- respect `prefers-reduced-motion` and keep hover movement subtle.

## Homepage archive

- on desktop, use a restrained two-column editorial layout: the recent-report list takes the flexible main column and a 270–300px category index sits alongside it;
- calculate category counts from the loaded post data, including explicit zero counts, and reuse the existing `?category=` navigation;
- keep report rows compact and omit empty subtitle markup so missing subtitles do not create artificial space;
- a HOME archive row shows the public category name, date and reading time, title, an explicit `subtitle` only when the post has one, tags and the read affordance — never a summary or description in the subtitle slot. The server (`functions/_seo.js`) renders the same rows and "more" button that `assets/site.js` renders, so the list does not change on hydration;
- at tablet and mobile widths, stack the recent reports first and the archive index second without horizontal overflow;
- keep the index typographic and border-led rather than turning it into a dashboard or adding popularity metrics.

## Admin category selection

- the new-report page must show all five report categories at once using native radio semantics;
- automatic type detection is an initial selection, not a lock: always allow a manual override and show whether the current state came from detection or direct selection;
- an unclassified report remains unselected and cannot be published until the administrator chooses a category;
- the submitted type values remain `daily`, `weekly`, `research`, `basics`, and `note`.

## Admin cover generation

- `/admin/` may generate a 900×1350 cover once from the locally uploaded report HTML before publishing; the public homepage never generates covers at runtime;
- prefer `meta[name="report-cover-selector"]`, then conservative cover/first-page candidates, and use the restrained editorial template when capture is unavailable or ambiguous;
- generated covers must immediately reuse the PC 1280, mobile 430, and mobile 360 crop previews and the same publish payload as manual JPG/PNG/WebP covers;
- automatic generation remains optional, failures must not block publishing, and manual cover upload must remain available.

## Admin blog copy screen

- `/admin/market/blog/` uses the same Admin header, pill navigation and bordered cards as the other Admin pages; the navigation has seven items and must stay on one row on desktop and in the two-column grid on phones;
- desktop: text (title, body, tags) on the left, the card image and the paste order on the right; one column below 900px;
- every copy control is a button at least 40px tall with its own result ("복사했습니다" / "복사 실패") shown on the button, and a failure also says what to do instead;
- fields are editable and 16px on phones so focusing one does not zoom the page;
- the body stays plain text: no rich formatting that a blog editor would rewrite;
- no confirm dialogs: choosing another date simply replaces the text;
- the 텔레그램 채널 card shows one state badge (설정 안 됨 / 아직 안 올림 / 올리는 중 / 올림 / 실패), the caption that would be posted (read-only) and one button. A channel post is public and cannot be taken back from the page, so the button asks for a second press within five seconds ("한 번 더 누르면 채널에 올립니다") instead of opening a dialog, and it is disabled once the session is posted.

## Admin announcements

- `/admin/market/announcements/` follows the existing dense, border-led Admin language rather than introducing a separate dashboard design;
- title/content are plain text fields and public rendering must escape them before preserving line breaks;
- datetime-local values are labeled KST and converted to UTC explicitly instead of inheriting the operator browser timezone;
- the list must keep type, audience, derived status, exposure window, timestamps, edit, and delete visible on desktop, then reflow to labeled rows on mobile without page-level horizontal overflow;
- Draft/Scheduled/Published/Expired are operational states, not decorative badges; use restrained emphasis and avoid status-chip proliferation.

## Report isolation

Uploaded reports are standalone documents and can contain global CSS rules. Do not assume their CSS is well-scoped.

Shared report UI should therefore be isolated from original report styles. The current implementation uses Shadow DOM in `assets/report-shell.js` for the top navigation and comments.

Space that shared UI takes in the page flow must exist in the first HTML, not be inserted by a script after the report has painted: the 52 px top bar spacer is written by the middleware for that reason. A fixed or Shadow DOM element that does not push content can still arrive by script.

Third-party stylesheets must not hold back a report's first paint. Google Fonts CSS links in uploaded reports are turned into self-applying preloads by the middleware. Report text starts in the fallback font and swaps when the web font lands (`display=swap`). When judging a report's look on a cold load, expect that brief fallback.

Do not replace the current model by directly merging report markup into the homepage DOM unless there is a strong architectural reason and regression testing is available.

## Comments UI

Desktop:

- comment section appears after the report
- composer may be visible immediately
- layout can use two columns for nickname/password where appropriate

Mobile:

- do not show a large composer immediately on entry to the comment section
- show comment heading/count and a `댓글 쓰기` control first
- expand the composer only when requested
- comment list remains visible without requiring composer expansion
- after successful submission, composer may collapse again

The comments UI should look like part of the site shell, not like part of the uploaded report design.

## Theme behavior

The homepage supports light/dark theme state. New site-level surfaces should consider both modes where practical.

Report contents themselves are not forcibly recolored by the site. Their original visual design should remain intact. Shared report navigation and comments can use a consistent site-controlled surface.

## Market calendar grid

- the weekday row and the day grid both use `repeat(7, minmax(0, 1fr))` (`assets/calendar.css`). A bare `1fr` lets a long holiday name widen its column, so the days stop lining up under the weekday row;
- a holiday or event tag is cut inside its cell: one line with an ellipsis on desktop, at most two lines on screens up to 760px. The full name stays in the tag's `title` and the day detail card;
- after a calendar change, check KO and EN at 360–430px and 1280px+ on months with long names (for example 2026-09, 2026-12, 2027-12): equal columns under the weekday row, no tag outside its cell, no page overflow.

## Market pages (`/market/`, session and sectors pages)

- no reader-facing text below 10px (`assets/market-close.css`; a test reads the stylesheet). Table cells are 11px (10.5px on phones), labels, states and notes 10px;
- the TODAY/1W/1M/HISTORY buttons and the date arrows and calendar button are at least 32px tall, 36px on phones (up to 430px), where the date controls take their own row;
- ranked rows (short-selling TOP5, sector and theme rankings) are one line: rank and name, the market as a small tag, the value on the right; a long name ends in an ellipsis. Their grid columns carry `min-width: 0` so a long name never widens the page;
- in the market-cap and sector tables the name column is left-aligned and the rank centred; numbers stay right-aligned;
- up to 860px the two investor-flow tables stack; up to 1060px rates and commodities stack. On desktop the two take equal columns (up to 10 rate and 7 commodity cards, three per row; VKOSPI follows VIX). The Asian indices are a row of three small cards under the major indices, titled 아시아 증시 / Asian Markets (two plus one full-width card on phones), shown only when the record carries them. Stock rankings follow the market breadth: per market the 52-week high/low counts with their basis beside them (장중 기준 · 네이버 금융 집계 / intraday · Naver Finance count), then three lists (gainers, losers, most traded) in three columns, one column up to 700px; a row is rank, name with a 상한가/하한가 badge, a muted close · value line that may wrap, and the change or value on the right. A last card alone in its row takes the whole row: in three columns (`:nth-child(3n+1)`), and in the rates' two phone columns (an odd last card). On phones the commodity cards are two per row;
- the Domestic Rates section (KOFIA yields, `rate-grid`) is one full-width row of four cards on tablet and desktop and two by two on phones; a card shows the yield in percent (bonds 3 decimals, CD 2), the change in bp and `date · 16:00 최종호가`. It appears only for the session's own day, and the sections after it are numbered one higher;
- the English pages name every KRX sector and theme in English (`krxGroupName` in `assets/locale.js`, keyed by index code). A new index code shows its Korean name until it is added there;
- indicator history charts: one series, a 2px line in `--market-blue` with a light area wash, hairline gridlines, an end dot and the latest value as the only direct label. The SVG plot stretches to its box (`preserveAspectRatio="none"`, `vector-effect: non-scaling-stroke`) and every label is HTML, so chart text is never scaled below 10px on a phone. The monthly table under the chart is the full, accessible view;
- check KO and EN at 360, 390, 768, 1024 and 1280px on TODAY, 1W, 1M, a session page and the sectors page: no page overflow, nothing outside its card, no table scrolling at 360px.

## Things not to add without explicit request

- view counts
- popular-post rankings
- badges or gamification
- auto-playing decorative animation
- large marketing hero graphics
- intrusive modals
- account/login UI

Leave room for future expansion, but do not pre-build unused UI that makes the current product heavier.
