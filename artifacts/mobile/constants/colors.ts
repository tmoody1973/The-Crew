/**
 * The Crew — print/letterpress palette.
 *
 * Single dark palette only (no light mode). Cream paper on deep ink.
 * Terracotta is the ONLY saturated accent — used for primary CTAs,
 * the today's-increment bar on the Hall ruler, the Inner 5 fill,
 * the DRIFTING ↑ arrow, and YES RSVP pills.
 *
 * Tier and drift state are conveyed by typography (weight + tracking),
 * not by color. Sympathy / Affinity / Unranked all collapse to stone.
 */

const print = {
  ink: "#1a1d29",
  ink2: "#3a3d4a",
  ink3: "#5a5d6a",
  paper: "#f4f1e8",
  stone: "#8a8475",
  terracotta: "#b34a2c",
};

const palette = {
  // — Print tokens (preferred for new code) —
  ink: print.ink,
  ink2: print.ink2,
  ink3: print.ink3,
  paper: print.paper,
  stone: print.stone,
  terracotta: print.terracotta,

  // Semantic aliases on the print system
  hairline: print.ink2,
  hairlineSoft: print.ink3,
  accent: print.terracotta,

  // — Legacy shadcn-style aliases (mapped onto print tokens so existing
  //   screens keep compiling while we restyle them screen-by-screen) —
  text: print.paper,
  tint: print.terracotta,

  background: print.ink,
  foreground: print.paper,

  card: print.ink,
  cardForeground: print.paper,

  primary: print.terracotta,
  primaryForeground: print.paper,

  secondary: print.ink2,
  secondaryForeground: print.paper,

  muted: print.ink2,
  mutedForeground: print.stone,

  accentForeground: print.paper,

  destructive: print.terracotta,
  destructiveForeground: print.paper,

  border: print.ink2,
  input: print.ink2,

  // App-specific tokens — tier colors all collapse to stone (typographic
  // ranking only). Inner 5 keeps terracotta because it's the one ring
  // the prototype highlights with the accent.
  inner5: print.terracotta,
  sympathy15: print.stone,
  affinity50: print.stone,
  unranked: print.stone,

  hallHoursRuler: print.terracotta,
  hallHoursFill: print.paper,
  hallHoursBackground: print.ink2,

  driftWarning: print.terracotta,
  driftOk: print.stone,
};

const colors = {
  light: palette,
  dark: palette,
  radius: 0,
};

export default colors;
