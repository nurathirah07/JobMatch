---
name: JobMatch
description: Scores how well a resume fits a job description, lists the missing skills, and tracks every job application on one board.
colors:
  bg: "#F1F3F5"
  surface: "#FFFFFF"
  text: "#1A1F26"
  muted: "#56606C"
  border: "#DDE1E6"
  accent: "#F5C400"
  accent-strong: "#E0B300"
  on-accent: "#1A1F26"
  track: "#E3E6EA"
  dash: "#A9B0B8"
  danger: "#B42318"
  add-bg: "#DCF2E3"
  add-text: "#0F5530"
  remove-bg: "#FBE6E3"
  remove-text: "#7A2118"
typography:
  display:
    fontFamily: Overpass
  body:
    fontFamily: Overpass
  code:
    fontFamily: Overpass Mono
rounded:
  control: "8px"
  card: "12px"
  pill: "999px"
spacing:
  unit: "4px"
---

# JobMatch: design system

## Overview
JobMatch scores a resume against a job post, shows which skills are missing, and tracks each application. The direction is **Route line**, with **code review** details for the parts that suggest changes.

- **World:** a rail map. Each job is a line, each skill or stage is a stop, and "You are here" shows where you stand. Overpass, a typeface based on road-sign lettering, carries the wayfinding feel.
- **Character:** orderly, hopeful, frank.
- **Signature:** the yellow rail with stops. A solid stop means reached or present; a dashed grey stop means not yet.
- **Review details:** suggested changes are shown as a diff, the way IT graduates already read code review. Missing skills are green `+` lines, and an AI rewrite is a `-` line followed by a `+` line.

The source mock-up is Option D on the design canvas: https://claude.ai/artifact/3MqdYLrNJwaTWbSJwgxwQc

## Colors
| Token | Light | Dark | Use |
|---|---|---|---|
| bg | `#F1F3F5` | `#111418` | Page ground |
| surface | `#FFFFFF` | `#1A1F26` | Cards, header, inputs |
| text | `#1A1F26` | `#E9ECEF` | Primary text, stop rings, focus outline |
| muted | `#56606C` | `#A0A8B2` | Secondary text |
| border | `#DDE1E6` | `#2C333C` | Hairlines around cards |
| accent | `#F5C400` | `#F5C400` | The rail, the primary button, the active nav bar, the Default badge |
| accent-strong | `#E0B300` | `#FFD426` | Primary button hover and press |
| on-accent | `#1A1F26` | `#1A1F26` | Text on yellow |
| track | `#E3E6EA` | `#2C333C` | The unfilled part of a line |
| dash | `#A9B0B8` | `#6B7480` | Dashed "not yet" stops, input borders |
| danger | `#B42318` | `#F97066` | Errors and Delete only |
| add-bg / add-text | `#DCF2E3` / `#0F5530` | `#12301F` / `#9BE3B4` | `+` lines in a diff block |
| remove-bg / remove-text | `#FBE6E3` / `#7A2118` | `#3A1714` / `#F7B3AA` | `-` lines in a diff block |

- Yellow is never used for text. On white it has a contrast of only 1.6:1, so it marks shapes: rails, bars, underlines and button fills with dark text.
- Green and red appear only inside diff blocks, plus red for errors. The rest of the screen stays grey, white and dark.
- Yellow covers at most about 10% of a screen.

## Typography
- **Overpass** for everything: 400 for body, 600 for labels, buttons and section headings, 700 for page titles and the score.
- **Overpass Mono** 400/500 only inside diff blocks. It is loaded with `preload: false`, because only those blocks use it.
- **Scale:** 13 (line labels), 14 (meta, buttons), 16 (body), 18 (card titles, h3), 20 (section headings, h2), 32 (page titles, `text-title`), 72 (the match score).
- **Tracking:** `tracking-tight` on titles and the logo; none on body text.
- **Numbers:** `tabular-nums` wherever figures line up (scores, points).
- Sentence case everywhere. No all-caps labels and no italics for emphasis.

## Layout
- 4px spacing unit. Use 16px inside compact cards, 20 to 28px in content cards, and 32px at page edges on desktop.
- App pages: header and content are capped at `max-w-6xl` (1152px).
- Match result: a wide column (score, diff blocks) beside a 360px column (the skills route). They stack below about 950px.
- Form pages: one column, max 28rem, with the form on a white card.
- Lists of resumes and applications are white cards with 12px gaps, not ruled rows.

## The route line (signature)
- **Stop** (`components/ui/Stop.tsx`): a 14px ring with a 3px border. `reached` = solid dark ring; `missing` = dashed grey ring.
- **Rail:** 4px yellow between reached stops; a 4px dashed grey line through stops not reached yet.
- **Where it appears:**
  - the match score as "You are here" on a line from 0 to 100;
  - the skills a job asks for, as a vertical route;
  - application stages on each tracker card (Saved, Applied, Interview, Offer);
  - the four resume sections on each resume card (stops only, no rail, because sections are not a sequence).
- Use a rail only where the items really are a sequence or a scale.

## Diff blocks (code review details)
- A white card with a header row (title on the left, a short count on the right), then lines in Overpass Mono 14px with a 1.75 line height.
- **Gutter:** line numbers on the left, 48px wide, muted. Then a 20px column for the `+` or `-` sign.
- **Context lines:** plain. **`+` lines:** add-bg and add-text. **`-` lines:** remove-bg and remove-text. A changed phrase inside a `+` line gets a slightly darker green highlight with a 2px radius.
- Every block that suggests adding a skill carries the honesty note: keep a line only if you have used that skill.
- Buttons go in a footer row: "Copy new wording" (secondary), "Suggest another" (quiet).

## Components
- **Button:** `primary` = yellow fill with dark text; `secondary` = 2px dark outline on white; `quiet` = muted text link that underlines on hover (used for Log out and "Suggest another"); `danger` = red text and a red hairline. All buttons are at least 44px high, 8px radius, 14px semibold. `buttonClass()` gives the same styles to links.
- **TextField:** white field, grey dashed-tone border (`dash`), and a dark border plus a 2px dark outline on focus. The label sits above the field, and the error below it in red.
- **Alert:** a white box with a hairline. Error = red text and a red hairline. Success starts with a solid stop.
- **Logo:** a dark ring with a yellow halo, followed by "JobMatch" in bold.
- **Text links:** dark text with a 2px yellow underline that turns dark on hover.
- **Nav:** muted text. The current page is dark, semibold, with a 4px yellow bar under it.

## Elevation and shape
- Radius: 8px for controls, 12px for cards, round for stops and pills.
- No shadows. Depth comes from white surfaces on the grey ground and from hairlines.

## Motion
- Colour, opacity and transform only, using `transition-colors` (never `transition-all`).
- 150ms for hover and press feedback, 200ms for things that enter.
- Easing: `cubic-bezier(0.23, 1, 0.32, 1)` (`ease-out-soft`).
- No looping animation except the loading spinner. `prefers-reduced-motion` turns transitions off.

## Focus and access
- Focus outline: 2px in the text colour, 2px offset. Yellow is too light to show focus on white.
- Touch targets are at least 44px high.
- The yellow rail and stops are decoration (`aria-hidden`); the same facts are always written in text next to them, such as "Projects not found" or "8 of 10 are on your resume".

## Do's and Don'ts
- Do: write the fact next to every stop or rail, so the meaning never depends on the shape alone.
- Do: keep green and red inside diff blocks.
- Don't: use yellow for text, icons or thin hairlines.
- Don't: join items with a rail when they are not a sequence.
- Don't: join meta details with middle dots. Write "resume.pdf, uploaded 22 Dec 2026".
- Don't: suggest a skill in a `+` line without the honesty note.
- Do: run `audit_ui` from the taste MCP on every changed screen before calling it done.
