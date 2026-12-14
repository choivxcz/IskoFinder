# IskolarFinder design notes

The authoritative visual and UX spec is [design-references/DESIGN_SPECIFICATION.md](../design-references/DESIGN_SPECIFICATION.md).
Earlier notes here (the Geist and "Almanac" directions) are superseded.

## Where the spec lives in code
- Tokens (colours, radii, shadows, fonts): `web/src/app/globals.css` (`@theme`), fonts in `web/src/app/layout.tsx`. Mobile mirrors them in `mobile/src/lib/theme.ts`.
- Primitives (Button, Badge, Card, LeadBadge, DemoBadge): `web/src/components/ui.tsx`.
- Scholarship card, MatchRuler, EligibilityChecks, ProvenanceTag: `web/src/components/scholarship.tsx`.
- Shell (248px sidebar on desktop, 56px top bar and 64px bottom tabs below `lg`): `web/src/components/AppShell.tsx`.

## Deviations from the spec (backend limits)
- Assistant has no thread list: the API keeps no conversation history.
- City/municipality is free text: `/reference/geo` lists regions and provinces only.
- No "source trust" filter facet: `/scholarships` has no such parameter.
- Tablet uses the mobile top bar, not a 72px icon rail.
- Mobile app uses the platform serif instead of bundling Newsreader.
