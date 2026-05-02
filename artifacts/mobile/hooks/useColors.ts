import colors from "@/constants/colors";

/**
 * Returns the print/letterpress design tokens.
 *
 * The Crew is dark-only — `useColorScheme` is intentionally NOT consulted;
 * the same palette is returned regardless of system appearance.
 */
export function useColors() {
  return { ...colors.dark, radius: colors.radius };
}
