import { Platform } from "react-native";

export const SERIF = Platform.select({
  ios: "Georgia",
  android: "serif",
  web: "Georgia, 'Times New Roman', serif",
  default: "Georgia",
}) as string;

export const SERIF_BOLD = Platform.select({
  ios: "Georgia-Bold",
  android: "serif",
  web: "Georgia, 'Times New Roman', serif",
  default: "Georgia",
}) as string;

export const SERIF_ITALIC = Platform.select({
  ios: "Georgia-Italic",
  android: "serif",
  web: "Georgia, 'Times New Roman', serif",
  default: "Georgia",
}) as string;

export const INTER = "Inter_400Regular";
export const INTER_MED = "Inter_500Medium";
export const INTER_SB = "Inter_600SemiBold";
export const INTER_BOLD = "Inter_700Bold";

export const tracked = {
  letterSpacing: 1.5,
  textTransform: "uppercase" as const,
};
