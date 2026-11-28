# NewsPress Standard Newspaper Design Rules

This document defines the canonical, permanent design, typography, fitting, and layout standards for **all** newspapers published on the NewsPress platform (Broadsheet, Berliner, A3, Tabloid, A4; Telugu, Hindi, English, and Regional publications). Every layout engine, DOM renderer, print exporter, balance auditor, and preflight check enforces these rules uniformly.

---

## 1. Golden Editorial Rules (Non-Negotiable)

1. **NEVER Cut or Truncate a Story (`0%` Silent Clipping)**
   - Every word and sentence of authentic editorial copy MUST appear in print.
   - Boxes must NEVER slice bottom lines via CSS `overflow: hidden` and must NEVER discard tail sentences (`slice(0, k)` is strictly prohibited).
   - Never inject generic filler or boilerplate sentences (`TELUGU_UNIQUE_EDITORIAL_SENTENCE_POOL` / `ENGLISH_UNIQUE_EDITORIAL_SENTENCE_POOL` padding is permanently banned).
   - **Clean Front-Page Continuations**: When a front-page story is longer than ~1,350 characters (or won't fit its Page 1 slot cleanly alongside other priority stories), split it **strictly at a sentence boundary**:
     - Page 1 ends with a prominent badge: `▶ 2వ పేజీలో...` (or `Cont. on Pg. 2`).
     - Page 2 starts with `1వ పేజీ తరువాయి` (or `Cont. from Pg. 1`) followed seamlessly by all remaining sentences.

2. **Immutable Body Typography — Fit Only via Photo & Headline Adjustments**
   - Body text `font-size` and `line-height` are **strict paper-wide constants**:
     - **Indic scripts (Telugu, Hindi, Tamil, Kannada, Malayalam, etc.)**: `10.0px` font size, `1.40` line-height, `4px` paragraph spacing.
     - **Latin / English**: `9.5px` font size, `1.35` line-height, `4px` paragraph spacing.
   - Body text is NEVER shrunk or enlarged on an individual story to cheat fit inside a container.
   - When fitting a story inside its assigned grid module:
     - **Too much empty space at the bottom of the box?**
       1. First **increase the Photo size** (updating both container/render height cleanly while preserving aspect ratio, up to the column-span max cap).
       2. If still spacious, **increase the Headline display size** (staying within the tier's `HEADLINE_SIZE_RANGES` max and hierarchy order).
     - **Story overflows the box height?**
       1. First **decrease the Photo size** cleanly down to the minimum bound for that column span (`minH`).
       2. If still tight, step **Headline size** down slightly toward the tier floor (`minPx`).
       3. If still overflowing at minimum photo/headline bounds, **expand the container height / adjust column wrap (`top` ↔ `left`/`right` wrap) or split cleanly to Page 2 continuation** — NEVER drop text or clip the bottom line (`scrollHeight <= clientHeight + 1px` verified *after* `columnFill: balance`).

3. **Zero Overlaps & Zero Edge Clipping**
   - Strictly `0px` overlap tolerance between any two elements:
     - **Page 1 Masthead** (`y: 16..184px` for Broadsheet): clipped strictly inside its `168px` slot; stories MUST start at or below `page1StoryStartY` (`196px+`), leaving a crisp visual rule/gap. Page 1 never renders a colliding inner folio header on top of the masthead.
     - **Inner Pages (Page ≥ 2) Folio Bar**: Ends by `58px`; stories start cleanly at or below `68px`.
     - **Advertisements & Ear Panels**: Treated as immutable grid obstacles; stories pack cleanly around them along vertical column tracks. Never render a solid black placeholder bar for missing ad artwork — always render structured bordered print creative or omit unconfigured filler ads.
     - **PRB Statutory Imprint (Last / Back Page)**: `imprintReserveHeightPx` (`68px` + `10px` safety buffer) is strictly reserved at the bottom of the last page so stories and cartons never collide with the legal print line.

---

## 2. Standard Page Formats & Grids

| Format | Default Cols | Masthead Max H | Page 1 Start Y | Inner Page Start Y | Imprint Reserve | Target Occupancy |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Broadsheet** (350×540mm) | 8 | 168 px | ≥ 196 px | ≥ 68 px | 68 px + 10 px gap | 78% – 94% |
| **Berliner** | 6 | 150 px | ≥ 174 px | ≥ 64 px | 64 px + 10 px gap | 76% – 92% |
| **A3** | 6 | 144 px | ≥ 168 px | ≥ 62 px | 62 px + 10 px gap | 76% – 92% |
| **Tabloid** | 5 | 132 px | ≥ 154 px | ≥ 58 px | 58 px + 8 px gap | 75% – 92% |
| **A4** | 4 | 116 px | ≥ 134 px | ≥ 54 px | 54 px + 8 px gap | 74% – 90% |

---

## 3. Broadsheet Front-Page & Multi-Page Packing Architecture (Real-Paper Standards)

Based on benchmark broadsheets (**Andhraprabha**, **Prajasakti**, **Namaste Telangana**, **V6 Velugu**):

- **Top Skyline Deck**: Split asymmetrically rather than monotonous equal rows:
  - e.g., **Left Sidebar Anchor** (1–2 cols, portrait photo or vertical column card) + **Hero Lead Story** (4–5 cols, L-wrap or split two-zone hero photo + multi-col deck + bullet highlights) + **Right Column Feature** (2 cols) — adjusted cleanly around any Front Page Ear Panels or Bottom-Right Jacket/Solus Ads.
- **Modular Column-Skyline Brick Packing**:
  - Instead of locking stories into rigid full-width horizontal shelves that freeze around an ad or tall lead block (leaving 40–55% blank space below), stories pack tightly down independent column skylines (`colY[0..N-1]`).
  - **20+ Year Design Principle for Two-Zone Stories**: 3–5 column stories with photos use either `top` panoramic hero (balanced ~1/3 to 1/2 photo-text rhythm) OR **In-Column / L-Wrap Side Photo (`left` / `right`)** where text flows cleanly alongside a 1–2 column photo and continues across full columns underneath (`FittedTwoZonePhotoStory`).
- **Zero Blank Pages Rule**:
  - If an intermediate page has zero categorized stories, the planner automatically redistributes remaining authentic stories, continuation blocks, and multi-column visual features so **zero pages across the edition are empty** and every active page exceeds `minOccupancyPercent`.
- **Restrained Special-Box Accent Budget**:
  - Maximum `15–20%` of stories on a page may use a tinted card/accent box (`anchor_box`, `pocket_cartoon`, `infographic_stat`). All standard news blocks sit cleanly on crisp white paper separated solely by `1px` vertical column rules (`#CBD5E1`) and horizontal deck hairlines.

---

## 4. Visual & Language Consistency Rules

1. **Brand Title & Masthead Integrity**:
   - The Masthead nameplate MUST always render the active publication's `masthead.title || brand.name`. Readymade template SVGs belonging to another paper name (e.g., `"THE NATIONAL CHRONICLE"`) must NEVER mask another paper's name (`"DAILY PRESS DISPATCH"`, etc.).
2. **Script & Language Isolation**:
   - A publication configured as Telugu (`te`), Hindi (`hi`), or English (`en`) must only pull language-matched wire/marketplace stories (unless explicitly configured as bilingual/`mixed`).
   - All Page 1 masthead metadata, inner page section badges (`ప్రధాన వార్తలు`, `జాతీయం`, `క్రీడలు`, etc. for Telugu; `FRONT PAGE`, `NATIONAL`, `SPORTS`, etc. for English), and continuation links must strictly match the publication's active language.
3. **Aspect-Safe Photo Rendering**:
   - Images preserve natural proportions (`width: 100%; height: auto; maxHeight: ...` or aspect-verified crop) so faces and embedded graphic numbers/text are never chopped off on left/right edges.

---

## 5. Mandatory Preflight Gate

Every edition must satisfy `src/config/newspaperDesignStandards.ts` invariants before PDF Export / Finalization:
- `0` block-vs-block, block-vs-ad, block-vs-masthead, or block-vs-imprint overlaps.
- `0` truncated stories (`overflowWords === 0`, full authentic sentence parity).
- `0` blank pages across the active page count.
- Strict typographic headline hierarchy (`Lead >= Secondary >= Standard >= Brief`) and locked uniform body font size across standard stories.
