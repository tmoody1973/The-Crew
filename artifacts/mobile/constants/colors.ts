export const PALETTE = {
  ink: "#1a1d29",
  paper: "#f4f1e8",
  stone: "#8a8475",
  ink2: "#3a3d4a",
  ink3: "#5a5d6a",
  terracotta: "#b34a2c",
  terracottaSoft: "#7a3020",
};

const dark = {
  text: PALETTE.paper,
  tint: PALETTE.terracotta,

  background: PALETTE.ink,
  foreground: PALETTE.paper,

  card: PALETTE.ink,
  cardForeground: PALETTE.paper,

  primary: PALETTE.terracotta,
  primaryForeground: PALETTE.paper,

  secondary: PALETTE.ink2,
  secondaryForeground: PALETTE.paper,

  muted: PALETTE.ink2,
  mutedForeground: PALETTE.stone,

  accent: PALETTE.terracotta,
  accentForeground: PALETTE.paper,

  destructive: PALETTE.terracotta,
  destructiveForeground: PALETTE.paper,

  border: PALETTE.ink2,
  input: PALETTE.ink2,

  inner5: PALETTE.terracotta,
  sympathy15: PALETTE.stone,
  affinity50: PALETTE.stone,
  unranked: PALETTE.ink3,

  hallHoursRuler: PALETTE.terracotta,
  hallHoursFill: PALETTE.terracottaSoft,
  hallHoursBackground: PALETTE.ink2,

  driftWarning: PALETTE.terracotta,
  driftOk: PALETTE.stone,

  ink: PALETTE.ink,
  paper: PALETTE.paper,
  stone: PALETTE.stone,
  ink2: PALETTE.ink2,
  ink3: PALETTE.ink3,
  terracotta: PALETTE.terracotta,
};

const colors = {
  light: dark,
  dark,
  radius: 0,
};

export default colors;
