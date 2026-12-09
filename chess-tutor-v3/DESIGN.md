---
name: Chess Tutor
description: A chess tutor that explains every move, yours and your opponent's, in plain English.
colors:
  page-slate: "#f1f5f9"
  card-white: "#ffffff"
  nav-slate: "#e2e8f0"
  hairline-slate: "#cbd5e1"
  muted-slate: "#45556c"
  ink-navy: "#213547"
  action-blue: "#155dfc"
  action-blue-deep: "#1447e6"
  board-maple: "#f0d9b5"
  board-walnut: "#b58863"
  verdict-good: "#15803d"
  verdict-inaccuracy: "#b45309"
  verdict-mistake: "#c2410c"
  verdict-blunder: "#b91c1c"
  arrow-played: "#2563eb"
  arrow-best: "#16a34a"
  arrow-reply: "#dc2626"
  arrow-attack: "#ea580c"
typography:
  headline:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.33
  title:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.55
  body:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: "0.025em"
  notation:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
rounded:
  sm: "4px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "20px"
components:
  button-primary:
    backgroundColor: "{colors.action-blue}"
    textColor: "{colors.card-white}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.action-blue-deep}"
  button-secondary:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.ink-navy}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
  button-secondary-hover:
    backgroundColor: "{colors.page-slate}"
  card:
    backgroundColor: "{colors.card-white}"
    rounded: "{rounded.sm}"
    padding: "16px"
  navbar:
    backgroundColor: "{colors.nav-slate}"
    rounded: "{rounded.sm}"
    padding: "8px"
  verdict-pill:
    rounded: "{rounded.pill}"
    typography: "{typography.label}"
    padding: "2px 8px"
---

# Design System: Chess Tutor

## Overview

**Creative North Star: "The Club Room"**

A quiet club room: a maple-and-walnut board on the table, plain paper, a coach who speaks when there is something to say. The interface is a calm frame around two things, the board and the coach's words, and everything else recedes. This is v1's look made explicit: a light slate page, white cards, a slate navbar and one restrained blue for actions.

Density is moderate. The board takes the most space on every screen, and the coach panel sits beside it on wide screens and below it on phones. Explanations follow v2's rule of one thing at a time: the key line first, everything else behind **Details**. Color is scarce on purpose, so when green, amber, orange or red appears it is a verdict.

**Key Characteristics:**
- The light slate page (`page-slate`) holds white cards with a hairline border and a small shadow.
- The classic maple/walnut board is the visual anchor; nothing competes with it.
- One action color (`action-blue`) for buttons, links, focus and the active tab.
- Verdict colors appear only as judgements: move quality, correct or wrong, errors.
- System sans (Inter where installed) for everything. Monospace only for engine lines (notation).

## Colors

A cool, near-neutral slate canvas, one blue for actions, and a small set of verdict colors that mean something every time they appear.

### Primary
- **Action Blue** (#155dfc, Tailwind v4 `blue-600`): primary buttons, links, focus rings, the active tab underline. Hover deepens to **Action Blue Deep** (#1447e6). v1 used `blue-500`; Tailwind v4's `blue-500` fails WCAG AA with white text, so v3 sits one step darker.

### Neutral
- **Page Slate** (#f1f5f9, `slate-100`): page background.
- **Card White** (#ffffff): every card and panel surface.
- **Nav Slate** (#e2e8f0, `slate-200`): the navbar and the captured-pieces strip (60% opacity).
- **Hairline Slate** (#cbd5e1, `slate-300`): secondary-button borders and inputs. Card borders are one step lighter (`slate-200`).
- **Muted Slate** (#45556c, `slate-600`): secondary text on the page background (meets 4.5:1 on Page Slate). `slate-500` is reserved for secondary text on white.
- **Ink Navy** (#213547): body text, inherited from v1.

### Board
- **Board Maple** (#f0d9b5) and **Board Walnut** (#b58863): chessboard2's classic squares from v1. The last move is tinted translucent yellow; the selected square is a stronger yellow.

### Verdicts (move quality, from v2)
- **Good** (#15803d): Best, Excellent, Good, Checkmate. Also imbalance changes that help the mover.
- **Inaccuracy** (#b45309), **Mistake** (#c2410c), **Blunder** (#b91c1c): v2's labels. Blunder red also marks changes that hurt the mover, and errors.

### Arrows (board explanations, from v2)
- **Played** (#2563eb), **Best** (#16a34a), **Reply / threat** (#dc2626), **Attack** (#ea580c), drawn at 75–80% opacity. Squares a fact is about get a 3px inset blue outline (`arrow-played`).

### Named Rules
**The Verdict Rule.** Green, amber, orange and red carry judgement only: move quality, correct or wrong, imbalance gains or losses, and errors. They are never decoration, never a category color and never a button fill. Actions are blue; everything else is slate.

## Typography

**Body Font:** Inter (with ui-sans-serif, system-ui, Segoe UI, Roboto fallbacks)
**Notation Font:** ui-monospace (SFMono-Regular, Menlo, Consolas)

**Character:** One sober sans for everything, like a club bulletin. Monospace appears only for engine lines, where notation alignment helps reading. Numbers that change or line up (evals, clocks, move numbers) use tabular figures.

### Hierarchy
- **Headline** (700, 1.5rem): page title in the header card ("Chess Tutor", "Chess Puzzle").
- **Title** (600–700, 1.125rem): the evaluation sentence and the move in a review card ("1…Nf6!").
- **Body** (400, 0.875rem, 1.43): explanations, plans, chat. The panel column keeps lines well under 75ch.
- **Label** (600, 0.75rem, uppercase, 0.025em tracking): section headings inside the coach panel ("Your turn", "Imbalances") and verdict pills. Section labels head content directly; never an eyebrow above another heading.

## Layout

The container is `max-w-screen-2xl` with a 16px gutter. Order: navbar, header card, then a two-column split from `lg` (1024px). The board column takes 60% (66% from `xl`) and the coach panel 40% (33%). Below `lg` everything stacks, with the coach panel after the board and controls.

The board is square and capped at `100vh − 15rem` so it fits the viewport with the status card above it. The eval bar is a 24–28px strip to its left. On wide screens the coach panel is sticky and scrolls internally. Cards are separated by 16px; inner padding is 16px (12px for the board card on phones). There is no horizontal scroll at 390px.

## Elevation & Depth

Flat cards on a tinted page. Depth comes from the page/card tonal step plus Tailwind's small default `shadow` (`0 1px 3px rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)`) and a hairline border. Only dialogs (promotion picker, PGN import) sit higher, over a 40% slate-900 scrim.

### Named Rules
**The One Layer Rule.** A card never contains another card. Inside the coach panel, structure comes from section labels, spacing and hairline dividers.

## Shapes

Small, consistent 4px radius (`rounded`) on cards, buttons, inputs and the board itself. Full pills only for verdict labels and chat suggestion chips. Borders are 1px hairlines.

## Components

### Buttons
- **Shape:** 4px radius, 8px × 16px padding, 600 weight.
- **Primary:** Action Blue fill with white text; hover Action Blue Deep. Use one per area for the main action ("New game", "Ask", "Review game").
- **Secondary:** white with a Hairline Slate border and Ink text; hover Page Slate. Used for Flip, Import or Export PGN, Hint and Cancel.
- **Icon:** a secondary button with 12px side padding and an 18px SVG icon at 1.75 stroke (browse ⏮ ◀ ▶ ⏭ as drawn icons, never glyphs).
- **Focus:** 2px Action Blue outline, 2px offset. **Disabled:** 50% opacity, not-allowed cursor.

### Cards
- **Corner Style:** 4px. **Background:** Card White. **Border:** `slate-200` hairline. **Shadow:** small default. **Padding:** 16px (12px on phones for the board card).

### Navigation
- v1's slate-200 bar holding text links; hover turns the link `slate-400` with white text. The active route is a white chip with a subtle shadow.

### Coach panel tabs
- The text tabs (Review / Position / Engine / Chat) sit on a hairline; the active tab gets a 2px Action Blue underline and Ink text. Arrow keys move between tabs. **Details** and **Glossary** are small toggle chips on the right (pressed: `slate-200` background).

### Review card (signature)
- Move in Title type (number + SAN + symbol), followed by a verdict pill tinted from the Verdict palette (50-level background, 200-level ring, verdict text color). Below: "Side · eval in words" in Muted Slate, then the problem in Blunder red and the better move in Good green, then up to two bullet points. "N more" (D) reveals the rest.

### Inputs
- 1px Hairline Slate border, 4px radius, 8px × 12px padding, Action Blue focus outline. The PGN textarea uses notation type.

### Board overlays
- Legal targets are a centered dot (22% of the square), or a ring on captures. Check is a red radial glow on the king. Explanation squares get the inset blue outline. Arrows follow the Arrow palette.

## Do's and Don'ts

### Do:
- **Do** keep the board the largest element on every screen.
- **Do** use the Verdict palette only for judgements (The Verdict Rule).
- **Do** keep secondary text at `slate-600` on Page Slate and `slate-500` or darker on white so it stays at AA contrast.
- **Do** put details behind Details (D) and show the key line first.
- **Do** use tabular figures for evals, clocks and move numbers.

### Don't:
- **Don't** nest cards (The One Layer Rule).
- **Don't** use a colored bar down one side of a box for status; use a verdict pill or tinted text.
- **Don't** use Unicode glyphs or emoji as interface icons. Chess piece glyphs in move lists and captured pieces are content, not icons, and stay.
- **Don't** style LLM chat answers as authoritative. They are the coach's grounded opinion (see PRODUCT.md, "Computed, not generated").
- **Don't** fill buttons with green, amber or red.
