# IskolarFinder AI — Visual & UX Design System Specification

> **Design Identity:** Warm Editorial Educational Technology  
> **Primary Canvas:** Warm Ivory (`#FAF8F4`)  
> **Primary Brand Accent:** Deep Forest Green (`#153E2B`)  
> **Scope:** Web (`web/`) & Mobile (`mobile/`) — Desktop, Tablet, and Smartphone

---

## 0. Mandatory Brand Tokens vs. Flexible Composition

To preserve visual cohesion without forcing artificial SaaS templates onto real data, implementation teams must treat this specification in two tiers:

### Non-Negotiable Contracts (Must Follow)
1. **Color Palette & Semantic Tokens:** Exact canvas (`#FAF8F4`), surface (`#FFFFFF`), linen (`#F3EFE6`), forest green (`#153E2B`), charcoal ink (`#181A18`), and accessible semantic foreground/background pairs. No purple, no neon accents, no decorative gradients.
2. **Typography Pairing & Weight Ceiling:** Editorial serif for display/page/card titles (`Newsreader` / `Instrument Serif`), clean sans-serif for UI/body (`Plus Jakarta Sans` / `Geist`), tabular monospace for dates, monetary amounts, counts, and provenance metadata. Maximum UI weight `600` (no heavy `700+` bold).
3. **Spacing & Radii Scale:** Strict adherence to the `4px`/`8px` spacing grid, hairline `1px` borders (`#E4DFD5`), and restrained elevation.
4. **Honesty & Provenance Labels:** Unverified web-search leads must display `"From a web search · check the post"` (`isLead`); every eligibility check, benefit, and deadline must visually distinguish `VERIFIED`, `EXPLICIT` (stated in source), and `AI_INTERPRETED` provenance; missing AI keys must visibly indicate retrieval-only mode; synthetic records must carry `"Demo data"`.
5. **Accessibility Invariants:** WCAG AA contrast (`>= 4.5:1` text, `>= 3:1` UI graphics), keyboard navigation, visible focus rings, screen-reader semantics, and `prefers-reduced-motion` support.

### Flexible Composition Decisions (Adapt to Real Data)
1. **Layout Proportions & Density:** Column widths and split ratios (e.g., `62/38` vs `66/34`) are visual guidance—adjust cleanly so real Filipino scholarship titles, long LGU names, and variable rule counts never truncate awkwardly or leave empty voids.
2. **Hairline Ledgers vs. Elevated Cards:** Prefer `1px` hairline-divided editorial rows (`border-y`) for sequential lists, deadlines, and tables; reserve elevated bordered cards for whole clickable opportunities, primary focal panels, and interactive dossiers.
3. **Conditional Panels:** Collapse or omit secondary insight panels when a view has zero items (e.g., empty town-search state or guest mode) rather than padding with filler KPI cards or fake metrics.

---

## 1. Color Palette & Semantic Tokens

### Surfaces, Canvas & Borders
| Token | Hex | Role |
|---|---|---|
| `--bg-canvas` | `#FAF8F4` | Primary page canvas (warm ivory) |
| `--bg-surface` | `#FFFFFF` | Elevated cards, inputs, drawers, popovers |
| `--bg-subtle` | `#F3EFE6` | Navigation rail, secondary editorial bands, muted headers |
| `--bg-muted` | `#EAE4D7` | Pressed surfaces, skeleton shimmer base, subtle dividers |
| `--border-hairline` | `#E4DFD5` | Default `1px` borders, horizontal ledgers, input outlines |
| `--border-strong` | `#CFC8BA` | Hover borders, secondary button strokes, active dividers |

### Ink & Brand Hierarchy
| Token | Hex | Contrast vs `#FAF8F4` / `#FFFFFF` | Role |
|---|---|---|---|
| `--ink-primary` | `#181A18` | `16.4:1` / `17.4:1` (AAA) | Headings, primary values, key labels |
| `--ink-secondary` | `#4E544E` | `7.3:1` / `7.7:1` (AAA) | Body copy, explanations, descriptions |
| `--ink-muted` | `#666C65` | `4.9:1` / `5.2:1` (AA) | Metadata captions, timestamps, placeholders |
| `--ink-on-brand` | `#FAF8F4` | `11.5:1` on `#153E2B` (AAA) | Text/icons on deep forest green |
| `--brand-primary` | `#153E2B` | `11.5:1` vs `#FAF8F4` (AAA) | Primary CTAs, active indicators, brand mark |
| `--brand-hover` | `#0E2B1E` | `14.1:1` vs `#FAF8F4` (AAA) | Hover/active state for primary buttons |
| `--brand-tint` | `#E8F0EB` | — | Soft botanical sage surface for eligible/verified emphasis |

### Expanded Semantic Status Matrix (WCAG AA Verified)
Every semantic badge pairs a subtle tinted background, an accessible `>= 4.5:1` ink foreground, and an optional `1px` border so color is never subtle or washed out.

| State | Background | Foreground Ink | Border | Typical Usage |
|---|---|---|---|---|
| **Success** (`QUALIFIED`, `MATCH`, `VERIFIED`) | `#E6F2EA` | `#14472D` (`9.4:1`) | `#B9D9C5` | All stated rules met, official verified source, document ready |
| **Info** (`OPEN`, `EXPLICIT`, `AI_INTERPRETED`) | `#EBF1F5` | `#1E4663` (`8.5:1`) | `#C4D6E3` | Open cycle, AI-interpreted rule note, town-scan activity, neutral guidance |
| **Warning** (`CLOSING_SOON <= 7d`, `VERIFY`, `MISSING`) | `#FDF5E3` | `#8A530B` (`6.0:1`) | `#EAD3A1` | Urgent deadlines (`<= 7 days`), `Verify` / `Needs info` rule checks, flagged items |
| **Lead / Unverified** (`isLead`) | `#F4EFE6` | `#5C4932` (`7.3:1`) | `#DFD3C0` | `"From a web search · check the post"` lead indicator |
| **Neutral** (`UPCOMING`, `ONGOING`, `CLOSED`) | `#F0EDE6` | `#4E544E` (`6.6:1`) | `#DCD6CA` | Inactive/closed cycles, general category tags, secondary counts |
| **Error / Danger** (`NOT_QUALIFIED`, `NO_MATCH`, `REJECTED`) | `#FCECEC` | `#992626` (`6.4:1`) | `#ECC2C2` | Ineligible check, rejected record, form validation error, destructive action |

> **Usage Guardrail:** Reserve Warning gold (`#8A530B` / `#FDF5E3`) strictly for deadlines `<= 7 days`, `VERIFY`/`MISSING` prompts, and review flags—never use gold as generic decoration.

---

## 2. Typography & Spacing System

### Font Families
- **Editorial Serif (`--font-serif`):** `Newsreader` or `Instrument Serif` (fallback: `Georgia, serif`)
- **UI & Body Sans (`--font-sans`):** `Plus Jakarta Sans` or `Geist` (fallback: `system-ui, sans-serif`)
- **Tabular Metadata (`--font-mono`):** `Geist Mono` or `JetBrains Mono` (`font-variant-numeric: tabular-nums`)

### Type Scale
| Role | Family | Desktop / Mobile | Line Height | Weight | Tracking |
|---|---|---|---|---|---|
| Hero Display | Serif | `56px` / `36px` | `1.04` | `500` | `-0.025em` |
| Page Title | Serif | `32px` / `26px` | `1.15` | `500` | `-0.02em` |
| Section Title | Serif | `24px` / `20px` | `1.22` | `500` | `-0.015em` |
| Opportunity Title | Serif | `20px` / `18px` | `1.25` | `500` | `-0.01em` |
| Body Lead | Sans | `16px` / `15px` | `1.6` | `400` | `0` |
| Body Default | Sans | `14px` / `14px` | `1.55` | `400` | `0` |
| Button / Control | Sans | `14px` / `14px` | `1.2` | `500`–`600` | `0` |
| Eyebrow / Provenance Tag | Mono | `11px` / `11px` | `1.2` | `500` | `+0.07em` (uppercase) |
| Metric / Date / Score | Mono | `12px` / `12px` | `1.3` | `500` | `+0.01em` |

### Spacing Scale (`4px` Base)
- `4px` (`space-1`): Badge icon-to-label gap
- `8px` (`space-2`): Chip groups, compact metadata row gaps
- `12px` (`space-3`): Input vertical rhythm, tight rule-list spacing
- `16px` (`space-4`): Mobile gutters, button horizontal padding, stacked card gap
- `20px` (`space-5`): Compact ledger row padding, secondary panel padding
- `24px` (`space-6`): Standard card padding, desktop column gaps
- `32px` (`space-8`): App workspace outer margin and major section breaks
- `48px`–`80px`: Landing page editorial breathing room

---

## 3. Core Screen Architecture & Original Product Experiences

Avoid cookie-cutter SaaS boxes (sidebar + 4 generic stat cards + generic table). Each screen uses purposeful editorial hierarchy shaped around Filipino scholarship workflows.

### A. Public Landing Page (`01-landing-page.png`)
- **Structure:** Sticky translucent ivory header (`72px`, `backdrop-filter: blur(10px)`) -> asymmetric 2-column editorial hero (`1200px` max width) -> monochrome trusted-sources hairline strip (`CHED`, `DOST-SEI`, `UniFAST`, `OWWA`, etc.) -> horizontal featured-opportunities ledger -> 3-column hairline-separated workflow (`Profile -> Rule Transparency -> Deadlines`) -> deep forest green CTA band -> minimal RA 10173 privacy footer.
- **Live Truthfulness:** Hero match preview and activity stats pull from live endpoints (`/stats`, `/activity`, `/featured`), clearly marking illustrative previews if no live records exist.

### B. Student Dashboard — Opportunity-First Briefing (`02-student-dashboard.png`)
Prioritize actionable scholarship opportunities, deadlines, and application momentum—**do not** lead with a generic 4-card KPI wall.
- **Editorial Briefing Header:** Warm serif greeting (`"Magandang araw, [Name]"`) paired with one concise, live summary sentence (e.g., *"You are currently eligible for 7 open programs—2 close within 7 days."*), plus a single primary `"Discover scholarships"` button and notification trigger.
- **Urgent Action Strip (Conditional):** Appears only when deadlines `<= 7 days` or incomplete tracker documents need attention—rendered as a sleek `#FDF5E3` / `#EAD3A1` hairline bar with direct `"Open checklist"` links.
- **Primary Workspace (`62% / 38%` asymmetric split on desktop):**
  - **Left (Dominant): Top Matched Opportunities:** Curated editorial list of the student's strongest matches (`QUALIFIED` / `LIKELY_QUALIFIED`), each displaying benefit summary, deadline urgency, match readiness meter (see Discovery below), and one-click `"Save"` or `"Inspect rules"`.
  - **Right: Momentum & Local Radar:**
    1. *Application Momentum:* Hairline-divided rows for active applications showing a slim `4px` document readiness bar (`"4 of 5 documents ready"`) and status pill—clicking opens the document checklist directly.
    2. *Chronological Deadlines:* Compact mono-date timeline (`Dec 19`, `Dec 28`, `Jan 08`) linked straight to each scholarship.
    3. *Local Town Radar:* Shows recent discoveries in the student's registered municipality/province (`region / province / municipality`) with `"From a web search"` trust badges where applicable.

### C. Scholarship Discovery — The Signature Experience (`03-scholarship-discovery.png`)
Make Discovery the unmistakable centerpiece of IskolarFinder AI—combining structured database filtering, live Philippine geographic discovery, and transparent eligibility visualization.
- **Unified Search & Geographic Command Header:**
  - Elevated `#FFFFFF` command bar (`52px` height, `12px` radius, `1px solid #CFC8BA`) uniting keyword search (`"Course, provider, or grant..."`) with an integrated **Philippine Location Selector** (`Region -> Province -> City / Municipality`).
  - **Town Web-Search Trigger:** When a signed-in student selects or searches a municipality, an inline **Geographic Discovery Banner** reports scan status (e.g., *"Quezon City scanned 2h ago · 4 local programs active"* or *"Run live search for Iloilo City"*), displaying a live progress pulse while fetching and clearly tagging returned web-search leads with `"From a web search · check the post"`.
- **Flexible Workspace Composition (`248px` Left Filter Rail + `1fr` Opportunity Stream + Optional `288px` Contextual Profile Lens):**
  - **Left Filter Rail (Hairline Panel, not heavy boxes):** Facets for `Eligibility Fit` (`Qualified`, `Likely`, `Show All`), `Status & Window` (`Closing <= 7d`, `Open`, `Ongoing`), `Education Level`, `Funding Coverage` (`Full Tuition`, `Monthly Stipend`), and `Source Trust` (`Verified Official`, `Include Web Search Leads`).
  - **Opportunity Cards (Information-Rich, Calm Density):**
    - Top meta row: Provider name + Source Trust badge (`Official Source` in sage vs. `From a web search · check the post` in lead-stone vs. `Demo data` if demo).
    - Title in `20px` Editorial Serif + right-aligned **Eligibility Visualization** (see below) + Save bookmark button.
    - Financial highlight row in tabular monospace (e.g., `₱8,000/mo stipend · Full tuition`) + deadline pill (warm ochre only if `<= 7 days`).
    - Bottom rule summary strip: Compact inline pills for matched/missing criteria (e.g., `✓ STEM Track`, `✓ GWA 1.45`, `? Income ITR needed`).
  - **Eligibility Visualization (Beyond a Single Number):** Instead of a bare `96%` badge, combine the `MatchResult` label (`Qualified`, `Likely Qualified`, `Needs Info`) with a **Segmented Rule Readiness Bar** (4–6 discrete horizontal segments colored by `MATCH` `#14472D`, `VERIFY` `#8A530B`, `MISSING` `#CFC8BA`, `NO_MATCH` `#992626`) + hover/tap popover summarizing `matched`, `missing`, and `toVerify` counts.
  - **Contextual AI Lens (Right Rail on Wide Desktop / Expandable Strip Below `1280px`):** Highlights *"Profile Unlock"* insights (e.g., *"Adding your household income bracket resolves 5 'Needs Info' scholarships"*) and links straight to the AI Assistant pre-loaded with the active search filters.

### D. Scholarship Details — Decision-First Hierarchy (`04-scholarship-details.png`)
Structure the detail view so a student can answer four questions in 10 seconds: *Can I trust this? Do I qualify? What does it pay? What do I do next?*
1. **Trust & Status Masthead (Full Width):**
   - Breadcrumb + Provider identity (`providerInfo.isOfficial`, `source.name`), `lastVerifiedAt` monospace timestamp, and direct links to the official announcement (`announcementUrl`) and application portal (`applicationUrl`).
   - Prominent contextual callout if `isLead === true` (*"From a web search · verify dates and rules on the original post"*), if `conflicts.length > 0` (data conflict alert), or if `isDemo === true`.
   - Serif title + primary action cluster: `Start / Open Application Tracker` (forest green), `Save`, and `Ask AI about this`.
2. **Financial & Coverage Ledger (Top Focal Band):**
   - Clean hairline-divided multi-column ledger (`border-y` inside `#FFFFFF` surface) listing `Tuition`, `Monthly Stipend`, `Allowances`, `Duration`, `Available Slots`, and `Renewal Conditions`. Each line carries a subtle provenance tag (`VERIFIED`, `EXPLICIT`, `AI_INTERPRETED`) with an expandable `"View source quote"` toggle showing `evidence`.
3. **Rule-by-Rule Eligibility Matrix (`65%` Main Column):**
   - Each requirement displays:
     - Status icon + semantic badge (`Match`, `Missing info`, `Verify`, `Not eligible`)
     - Clear requirement rule text + personalized explanation (`check.explanation`) comparing against the student's profile
     - Provenance pill (`EXPLICIT` vs. `AI_INTERPRETED` vs. `VERIFIED`) + expandable source evidence snippet
     - Inline deep-link (`"Complete GWA in profile ->"`) when a rule outcome is `MISSING`.
4. **Documents & Official Instructions (`65%` Main Column):**
   - Interactive required-documents checklist (`isReady` synced directly to `Application.documents`) + numbered application steps (`applicationInstructions`, `applicationMethod`, `hasApplicationFee`).
5. **Sticky Assessment & Cycle Timeline (`35%` Right Rail):**
   - AI Eligibility Summary card (`MatchResult`, segmented rule bar, `summary` prose, `"Test an edge case with AI ->"` button) + Academic Cycle Timeline (`periods`: `opensOn`, `closesOn`, `academicYear`).

### E. AI Scholarship Assistant — Editorial Research & Advisory Desk (`05-ai-assistant.png`)
Do **not** replicate a generic centered chat clone. Design an **Advisory Desk** where structured scholarship data, rule citations, and profile context live naturally inside the dialogue.
- **3-Zone Desktop Composition (Adapts cleanly on smaller screens):**
  - **Left (`260px`, collapsible):** Past advisory threads grouped by topic/date + `"New inquiry"` button.
  - **Center (`1fr`, max reading width `740px`):** Calm `#FAF8F4` reading canvas with editorial spacing:
    - User turns appear as crisp `#F3EFE6` right-aligned or compact bordered blocks.
    - Assistant turns read like structured editorial briefings (`Newsreader` subheadings when comparing programs + `14px` sans-serif answers) with **Native Embedded Components**:
      1. **Inline Scholarship Dossier Chips/Cards:** Compact clickable scholarship cards inside the message showing match status, deadline, and `"Inspect"` / `"Add to tracker"` actions.
      2. **Rule-Comparison Table:** Clean hairline grid when the student asks to compare 2–3 scholarships (Tuition, Stipend, Deadline, Missing Docs).
      3. **Verifiable Source Citations:** Numbered inline badges (`[1]`, `[2]`) linking directly to a compact footnote strip at the bottom of the turn showing source name + provenance (`Official CHED page` or `Web search lead`).
    - **Transparent Mode Banner:** If running without an AI key (`retrieval-only`), a calm `#EBF1F5` notice explains: *"Retrieval mode active — showing ranked database matches from your profile."*
  - **Right (`300px`, Context Shelf):** Displays the student's active profile snapshot in scope (`Course`, `GWA`, `Municipality`), pinned scholarships referenced in this conversation, and contextual follow-up prompts grounded in the current thread (never generic filler prompts).

### F. Application Tracker (`06-application-tracker.png`) & Admin Verification Console (`07-admin-dashboard.png`)
- **Application Tracker (`06`):** Horizontal stage filter (`All`, `Preparing`, `Submitted`, `Awarded`, `Archived`) -> hairline-divided application rows that expand in-place (or open a side drawer) to reveal the interactive document readiness checklist, personal notes editor, submission date stamp, and countdown warning if closing within 7 days.
- **Admin Console (`07`):** High-trust editorial workbench—top health strip (`Pending Verification`, `Flagged Conflicts`, `Active Sources`, `Last Scan`) -> split workspace with a keyboard-navigable Review Queue on the left and quick field-level provenance inspection (`EXPLICIT` vs. `AI_INTERPRETED` vs. `conflicts`) on the right, plus Sources & Audit access.

---

## 4. Navigation, Component Dimensions & Elevation

### Navigation Dimensions
- **Public Top Bar:** `72px` height, `1px` bottom border `#E4DFD5`.
- **Desktop Sidebar (`>= 1024px`):** `248px` fixed width (`#F3EFE6`, `1px` right border `#E4DFD5`), collapsible to `72px` icon rail on compact viewports. Nav items: `40px` height, `8px` radius, `12px` horizontal padding.
- **Mobile Header & Tab Bar (`< 768px`):** `56px` compact top bar + `64px` (plus safe-area bottom inset) fixed bottom tab bar with max 5 primary destinations (`Home`, `Discover`, `Assistant`, `Tracker`, `Profile`).

### Radii, Shadows & Control Sizing
- **Radii:** `12px` cards/drawers, `16px` hero preview, `10px` inputs, `8px` app buttons, `9999px` pills/chips.
- **Shadows:**
  - *Rest Card:* `0 1px 2px rgba(24, 26, 24, 0.03)` + `1px solid #E4DFD5`
  - *Elevated / Sticky Dossier / Popover:* `0 8px 24px -4px rgba(21, 62, 43, 0.07), 0 2px 6px rgba(24, 26, 24, 0.03)` + `1px solid #E4DFD5`
- **Touch & Click Targets:** `40px` standard desktop button height; **`44px x 44px` minimum** for all interactive targets on tablet and mobile.

---

## 5. Purposeful Responsive Transformation (`08`–`12`)

Complex multi-pane desktop layouts must **re-architect** for mobile ergonomics—never simply stack three desktop sidebars vertically.

| Screen | Desktop (`>= 1024px`) | Tablet (`768px–1023px`) | Mobile (`< 768px`, `08`–`12`) |
|---|---|---|---|
| **Shell** | `248px` sidebar + fluid canvas | `72px` icon rail (expandable overlay) | `56px` top bar + `64px` bottom tabs; secondary routes (`Settings`, `Graph`) live in `Profile` |
| **Student Dashboard (`08`)** | Greeting + 62/38 split (Matches / Deadlines & Momentum) | 2-col condensed split; urgent strip full-width | Top urgent banner -> horizontal swipeable **"Closing Soon & Active Tracker"** cards -> vertical **Recommended Matches** stream |
| **Discovery (`09`)** | Filter rail + Listings + AI Context rail | Slide-over filter drawer + single-col list + top AI insight bar | Sticky compact search+location bar -> horizontal scrollable quick-filter chips + **"Filters (3)"** bottom sheet trigger -> single-col cards with condensed 2-line rule pills |
| **Details (`10`)** | Masthead + 65/35 sticky right rail | Sticky top match summary bar + single-col sections | Sticky bottom CTA bar (`Save` + `Track / Apply` + `Match Pill`) + horizontal segmented jump tabs (`Summary`, `Eligibility`, `Documents`, `Apply`) to avoid endless scrolling |
| **AI Assistant (`11`)** | Threads + Chat + Context Shelf (3-pane) | Chat + toggleable right Context drawer | Full-height thread; top header opens **Threads** drawer (left) and **Profile & Cited Programs** bottom sheet (right); compact composer pinned above keyboard |
| **Tracker (`12`)** | Filter tabs + expandable ledger rows | Filter tabs + 2-column card grid | Segmented status pills + vertical tracker cards with tap-to-open **Document Checklist Sheet** and swipe/button status updates |

---

## 6. Motion Design & Behavioral Choreography

All motion uses restrained editorial physics (`cubic-bezier(0.22, 1, 0.36, 1)`)—snappy, calm, and purposeful.

| Element | Trigger & Behavior | Timing & Easing |
|---|---|---|
| **Page / Route Reveal** | Subtle `10px` upward translate + opacity fade on main content mount; list items stagger (`40ms` per item, capped at first 6 visible cards so long lists never lag). | `320ms` / `cubic-bezier(0.22, 1, 0.36, 1)` |
| **Scholarship Cards** | Hover transitions border `#E4DFD5 -> #CFC8BA`, subtle shadow lift, and bookmark icon scale (`1 -> 1.12 -> 1`) on save toggle. | `180ms ease-out` |
| **Eligibility Indicators** | Segmented rule readiness bar animates segment widths sequentially from left on first reveal; expanding a rule's `"Why?"` / `"Source quote"` uses smooth height/opacity accordion (`220ms`). Updating a missing profile field flashes the newly matched row briefly in `#E6F2EA` (`600ms`). | `220ms–350ms ease-out` |
| **Search & Filtering** | Typing/filter toggles show an unobtrusive top progress hairline while fetching; results crossfade (`150ms`) without jumping scroll position. Active town web-search shows a calm breathing dot (`#153E2B`) until new leads settle cleanly at the top with a subtle `"New"` indicator. | `150ms` crossfade; `1.6s` gentle pulse |
| **Navigation** | Tab and segmented control indicators glide horizontally to the active label; mobile bottom sheets slide up with spring-damped deceleration (`280ms`). | `200ms–280ms` |
| **AI Assistant Turns** | Assistant prose streams smoothly at line level; embedded scholarship dossier cards reveal cleanly once their structured payload resolves (no layout jump—reserve subtle skeleton height). Hovering a `[1]` citation softly highlights its matching footnote (`#E8F0EB`). | `180ms` fade-in per block |

---

## 7. Accessibility & Reduced-Motion Standards (WCAG 2.1 AA)

1. **Keyboard Navigation:**
   - Full `Tab` / `Shift+Tab` traversal across all controls; `"Skip to main content"` link visible on first focus.
   - Roving `tabindex` (`ArrowLeft`/`ArrowRight`) inside tab bars, segmented controls, and filter chip groups.
   - Global `/` or `Cmd/Ctrl+K` focuses Discovery search (when not typing in an input); `Esc` closes active drawers, modals, and filter sheets.
2. **Focus Management:**
   - Every interactive element renders a high-visibility focus ring: `2px solid #153E2B` with `2px` `#FAF8F4` offset (`:focus-visible`).
   - Opening a mobile filter sheet, detail modal, or thread drawer traps focus inside and restores focus to the triggering element upon close.
3. **Color Independence & Semantics:**
   - Status is never communicated by color alone—every badge pairs a distinct Lucide icon (`Check`, `AlertTriangle`, `HelpCircle`, `X`, `Search`) and explicit text label (`Qualified`, `Verify`, `From a web search`).
   - Semantic landmarks (`<header>`, `<nav aria-label="...">`, `<main>`, `<aside>`) and `aria-live="polite"` announcements for dynamic search result counts, checklist saves, town-search completion, and AI response completion.
4. **Reduced Motion (`prefers-reduced-motion: reduce`):**
   - Disable all translate/scale/stagger entrance animations, GSAP scroll triggers, and shimmer sweeps.
   - Replace motion transitions with instant state changes or `<= 100ms` subtle opacity fades; keep loading spinners/dots static with explicit status text (`"Searching Quezon City..."`).
