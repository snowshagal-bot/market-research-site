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
- desktop uses a restrained text `KO | EN` control beside the theme toggle;
- mobile puts a `Language` section at the bottom of the hamburger menu instead of adding another header button;
- no flag icons;
- explicit homepage language switches preserve the current `?category=` value, and About switches between `/about/` and `/en/about/`;
- the active locale is clear but visually secondary to report navigation.

Header labels:

- The seven links in the editorial header stay on one line. At 1024px and above, distribute them across the same content width as the TODAY strip. Keep the existing thin active rule and mobile navigation.
- Header category links use the `assets/locale.js` category labels word for word (KO `시장 입문`, not `시장 입문서`), the same names as the category page heading, footer, admin and report titles. Only the mobile quick nav shortens two of them: KO `인사이트` / `입문`, EN `Insights` / `Basics`. `tests/category-naming.test.mjs` enforces this.
- The mobile bottom bar holds six tabs in this order: Home, Insights, Research, Basics, Daily, Market (KO 홈 · 인사이트 · 리서치 · 입문 · 데일리 · 마켓). Weekly stays in the 더보기 / More menu, which repeats nothing the bar already has. At 360px and below the tab labels drop to 10px so every label stays on one line. `scripts/editorial-header.mjs` generates it; `404.html` gets the same header.
- Pages that share a subject are joined by a row of tabs under the header (`.section-tabs`): 분석 = 전체 / 투자 인사이트 / 리서치 (`/analysis/`, `/notes/`, `/research/`), 입문 = 글 / 데이터 길라잡이 / 용어 사전, 마켓 = 오늘 / 데일리 / 위클리. `/analysis/` is a list of Insights and Research together, not a post type; a post stays `note` or `research`. The first two groups come from `sectionTabs` in `scripts/editorial-header.mjs`.
- Every market page, 공시 and 캘린더 also carry six data links, each a line icon with its written name (`MARKET_UI.navigation`): 마감 요약, 날짜별 기록, 투자자별 수급, 업종·테마, 공시, 캘린더. On phones they are a 3 × 2 grid on `/market/` and one compact row elsewhere. Never show an icon without its name. `tests/section-tabs.test.mjs` checks both rows.
- Keep the owl asset's original colors in both themes. The Georgia wordmark uses the existing light and dark ink colors. The site introduces itself with one line, `brandCopy` in `scripts/editorial-header.mjs` (KO `종목 추천 대신, 시장을 읽는 법`): in the masthead on desktop, at the top of the homepage on phones (`.home-intro`, it scrolls away) and on the 40 px line under the bar of every Korean report. The footer and About add the second sentence. Do not write another slogan elsewhere.
- Check KO and EN in both themes from 320px through 1920px. Research Tools and reports retain their compact headers. The report bar stays 52px high; the Korean intro line under it is 40px. `REPORT_HEAD_HEIGHT` in `functions/_middleware.js` reserves the sum.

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

## One name per page

A page has one public name everywhere: 용어 사전 / Glossary, 캘린더 / Calendar, 공시 / Disclosures, 마켓 / Market, 저장한 글 / Saved, 환율 도구 / Currency Tools.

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
