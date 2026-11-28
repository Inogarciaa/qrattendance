export const colors = {
  // Figma Cobalt / Royal Blue primary palette
  brand: "#1d4ed8",
  brandLight: "#3b82f6",
  brandDark: "#1e40af",
  brandSoft: "#eff6ff",
  tint: "#f0f7ff",

  // Figma Login & Hero header
  headerBlue: "#1e40af",
  headerBlueLight: "#2563eb",
  navy: "#0f172a",
  navy2: "#1e293b",

  // Status & semantic colors
  green: "#10b981",
  greenSoft: "#ecfdf5",
  amber: "#f59e0b",
  amberSoft: "#fffbeb",
  red: "#ef4444",
  redSoft: "#fef2f2",

  // Neutral surfaces & backgrounds
  bg: "#f8fafc",
  surface: "#ffffff",
  surfaceSubtle: "#f1f5f9",
  text: "#0f172a",
  textSecondary: "#475569",
  muted: "#64748b",
  border: "#e2e8f0",
  borderLight: "#f1f5f9",
  white: "#ffffff",
  black: "#000000",
  overlay: "rgba(15, 23, 42, 0.6)",
  scannerBg: "#18181b",
};

export const statusColors = {
  present: { fg: colors.green, bg: colors.greenSoft, label: "Present" },
  late: { fg: colors.amber, bg: colors.amberSoft, label: "Late" },
  absent: { fg: colors.red, bg: colors.redSoft, label: "Absent" },
  live: { fg: colors.green, bg: colors.greenSoft, label: "Live" },
  upcoming: { fg: colors.brand, bg: colors.tint, label: "Upcoming" },
  closed: { fg: colors.muted, bg: "#f1f5f9", label: "Closed" },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const radius = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  xxl: 32,
  pill: 999,
};

export const shadow = {
  card: {
    shadowColor: "#0f172a",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 16,
    elevation: 2,
  },
  floating: {
    shadowColor: "#0f172a",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.09,
    shadowRadius: 24,
    elevation: 6,
  },
  tabBar: {
    shadowColor: "#0f172a",
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 8,
  },
};

export const fonts = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  extrabold: "Inter_800ExtraBold",
};

export const type = {
  h1: { fontFamily: fonts.bold, fontSize: 24, letterSpacing: -0.6, color: colors.text },
  h2: { fontFamily: fonts.bold, fontSize: 18, letterSpacing: -0.4, color: colors.text },
  h3: { fontFamily: fonts.semibold, fontSize: 15, letterSpacing: -0.2, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 14, color: colors.text },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  small: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted },
  tiny: { fontFamily: fonts.medium, fontSize: 11, color: colors.muted },
};
