# DESIGN.md: Groundfile

## Direction
Design Read: landing for developers who use coding agents; calm, documentary, "written down" language.
  MODE      → Persuade
  PALETTE   → analogous cool moss: canvas oklch(.972 .006 135) #f4f6f1, ink oklch(.23 .025 140) #1c261e, muted #5b665c, single accent moss oklch(.48 .1 140) #3f6b3f, margin-note rule #c9d1c6
  TYPE      → Newsreader 500-650 display (a document voice) / Instrument Sans body / JetBrains Mono for file names and code
  LAYOUT    → "annotated manuscript": generated AGENTS.md set as a page with margin notes citing the repo file each line came from
  MOTION    → calm: none beyond copy feedback and a 160ms note highlight on hover
  IMAGERY   → typographic-none: the generated document is the picture
  SIGNATURE → every line of the sample AGENTS.md carries a margin citation (package.json scripts, .github/workflows/ci.yml)
Dials: VARIANCE 5 / MOTION 2 / DENSITY 5. Shape: 8px everywhere.

## Lint waivers
- impeccable `overused-font` on Instrument Sans: it is the body face only, never display (anti-slop item 5 allows it as body).
- impeccable `cramped-padding` on full-bleed sections and `flat-type-hierarchy`: static-analysis false positives (inset comes from `.wrap`, sizes from `clamp()`); checked in screenshots at 1440, 768 and 390px.
- impeccable `em-dash-overuse`: counts CLI flags such as `--fail-above`; visible copy has no em or en dashes.
