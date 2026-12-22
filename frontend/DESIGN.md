---
name: JobMatch
description: Scores how well a resume fits a job description, lists the missing skills, and tracks every job application on one board.
colors:
  bg: "#FDFDFC"
  surface: "#F3F3F1"
  text: "#111111"
  muted: "#575757"
  border: "#E0E0DD"
  accent: "#0A7A78"
  on-accent: "#FDFDFC"
  danger: "#B42318"
typography:
  display:
    fontFamily: Epilogue
  body:
    fontFamily: Epilogue
rounded:
  default: "6px"
  pill: "999px"
spacing:
  unit: "4px"
---

# JobMatch: design system

## Overview
JobMatch scores how well a resume fits a job description, lists the missing skills, and tracks every job application on one board. It uses the **Counter Notice** direction (modern-minimal). Mood: plain, competent, kind, scannable, useful.
Signature move: black with no hue on white, and one teal that means "in / open / available". The listings themselves (resumes, applications, with real facts in columns) are the page.

## Colors
- **bg** `#FDFDFC`
- **surface** `#F3F3F1`
- **text** `#111111`
- **muted** `#575757`
- **border** `#E0E0DD`
- **accent** `#0A7A78`
- **on-accent** `#FDFDFC`
- **danger** `#B42318` — errors and destructive actions only. Added to the direction because forms need an error colour.

Dark mode: bg `#141414`, surface `#1D1D1C`, text `#EDEDEB`, muted `#A3A3A0`, border `#31312F`, accent `#52CFC6`, on-accent `#062220`, danger `#F97066`.
Accent covers at most 10% of any screen; neutrals carry the layout.

## Typography
- Display: Epilogue 700
- Body: Epilogue 400 / 500 (one family)
- Scale: 1.25 ratio, 16px body, h1 clamp(2.5rem, 4.5vw + 1rem, 4.5rem) on the landing page only; app page titles 28px; listing title 20px
- Tracking: display -0.03em, body 0

## Layout
- Spacing: 4px unit, 8px rhythm; dense lists: rows 64–88px, filters inline above results
- Form pages: one column, max 28rem wide
- App pages: max 64rem wide

## Elevation and shape
- Radius: 6px for controls and listings / 999px for state pills
- Lines: hairline rows; state pills outlined in 1px
- Shadow: none

## Motion
Still. A pill changes state on click. Easing `cubic-bezier(0.16, 1, 0.3, 1)`; durations 120ms; colour, opacity and transform only. Respect prefers-reduced-motion.

## Components
Buttons, inputs and cards inherit the radius and line rules above. Every interactive element has hover, focus-visible, active and disabled states. Touch targets are at least 44px high.

## Do's and Don'ts
- Don't: show fake listings with real-looking names
- Don't: use the teal for anything but availability, the primary action and success
- Don't: hide filters in a sidebar on desktop by reflex
- Don't: add counters or marquees
- Do: run `audit_ui` from the taste MCP on every changed screen before calling it done.
