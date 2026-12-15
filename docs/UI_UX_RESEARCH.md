# UI/UX research for the IskolarFinder redesign

Done on 15 December 2026, before the redesign. This records what was actually looked at and what it changed.

## How the research was done (and its limits)

- Each site below was opened in a real browser (Playwright, Chromium, 1440×900). I captured the first screen, scrolled 1,400px, captured again, and read the computed fonts and the number of running animations.
- That shows composition, type, density and scroll behaviour. It does **not** show every hover state, page transition or logged-in flow. Where a note is about interaction, it says what was observed.
- **Not visited:** Mobbin, Page Flows, Refero and SaaSFrame need accounts. The Awwwards and Godly galleries were not opened; their award sites lean on effects that the anti-slop rules exclude for a working tool.

## Sites examined

| Site | URL | What was observed |
|---|---|---|
| Bold.org | https://bold.org/scholarships/ | Headline with inline category chips ("by State, Major, or Academic Year"). One full-width keyword box, then a **horizontal filter row** (Education level, Category, Status, No-essay toggle, Sort) above full-width results. On load: a cookie dialog, a live "$18,548,333 awarded" banner and a "Joshua won $1,000" toast all compete for attention. Inter 32px/700. |
| Scholarships360 | https://scholarships360.org/scholarships/search/ | Same "explore by grade level, state, background, major" headline, with keywords coloured as links. The right rail is a wall of endorsement logos (CNN, US News, Duke) and a winner carousel. Results start below the fold. Open Sans. |
| GOV.UK, Student finance | https://www.gov.uk/student-finance | 48px heading, a plain **"Contents" list** of the page's sections, and a **"Part of: step by step"** sidebar with numbered stages and "Show all steps". No running animations (0). GDS Transport. Clear for people under stress who just need the answer. |
| Linear | https://linear.app/ | **Two-tone headline:** the first sentence in white, the second in grey. The product process drawn as connected stages (Intake → Plan → Build → Review) with thin connector lines. Inter Variable, weight 590. |
| Stripe | https://stripe.com/ | Two-tone headline (dark, then muted), weight 300 at 48px. **Visible vertical guide lines** at the container edges give a sense of precision. A live-updating figure sits above the headline. A chat pop-up appears on load. |
| Mercury | https://mercury.com/ | One centred headline over a single atmospheric photograph, with the main action (email + "Open account") inline in the hero. Custom display face (arcadiaDisplay, weight 480). |

## Patterns adopted, and where

| Pattern | From | Used in IskolarFinder |
|---|---|---|
| Two-tone headline: a statement, then a quieter second sentence | Linear, Stripe | Landing hero and section headings: the claim in ink, the qualifier in muted ink. No gradient text. |
| Process drawn as connected stages | Linear | Landing "How it works": the real pipeline stages (Found → Read → Checked → Matched), joined by a hairline, each with what actually happens. |
| Container guide lines | Stripe | Landing only: hairline rails on the content edges, so sections read as one ruled ledger page instead of floating cards. |
| Page contents list and numbered steps | GOV.UK | Scholarship detail: a sticky "On this page" list and "How to apply" as numbered steps. |
| Full-width results with filters beside or above | Bold.org | Directory: results as a dense divided list spanning the width; facets in a slim rail on desktop, a bottom sheet on mobile. |
| Hero action inline with the headline | Mercury | Landing hero keeps the search box right under the headline, so you can start searching straight away. |
| Restraint in motion (0 running animations) | GOV.UK | Working screens (directory, admin, review) don't move on their own. Motion is kept for feedback (press, save, open/close) and one hero entrance. |

## Patterns deliberately rejected

- **Live money tickers, winner toasts, "5 reps available" pop-ups** (Bold.org, Stripe). They pressure instead of inform, and we have no real award totals to show.
- **Endorsement logo walls and testimonial carousels** (Scholarships360). We have no endorsements; inventing them is against the brief.
- **Cookie walls covering content.** Not needed: the site sets no tracking cookies.
- **Purple/blue brand accents and gradient art** (Stripe, Bold.org). Off-identity, and a marker of generic AI-made design.
- **Scroll-triggered fade-ins on every section.** They hide content until scrolled into view and add nothing on a page people read.

## Resulting direction: "the ledger"

A scholarship record is a ledger entry: who offers it, what it pays, what it needs, and where each fact came from. The identity follows that:

- **Type:** Newsreader (serif) for headings, for an academic, editorial voice. Geist for interface text: crisp at small sizes in dense lists. Geist Mono for figures, dates and counts.
- **Colour:** warm ivory ground (#F8F7F2), white surfaces, forest green (#174C3C) only for primary actions and "yes" states, and muted sage (#F0F2EC) for secondary surfaces. Warning amber and danger red are reserved for eligibility and deadline meaning.
- **Structure:** hairline rules and divided lists over stacks of cards. Cards only where something is a separate object (a scholarship in a rail, a dialog).
- **Motion:** a 160ms press, 200–250ms popovers and sheets with a strong ease-out, one hero entrance, and nothing scroll-linked on working screens. Everything is reduced under `prefers-reduced-motion`.
