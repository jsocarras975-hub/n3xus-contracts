export const colors = {
  navy: "#0a1730",
  navyCard: "#12244a",
  accent: "#0d8cbf",
  gold: "#d4af37",
  ink: "#f2f5fa",
  muted: "#9fb2cc",
  line: "#24365e",
  ok: "#2fbf71",
  warn: "#e0a100",
  bad: "#e5534b",
  inputBg: "#0e1e3d",
};

export const statusColor: Record<string, string> = {
  draft: colors.muted,
  sent: colors.accent,
  viewed: colors.warn,
  signed: colors.ok,
  expired: colors.bad,
  declined: colors.bad,
  voided: colors.bad,
};
