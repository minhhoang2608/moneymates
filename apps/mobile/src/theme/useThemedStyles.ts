import { useMemo } from "react";

import { useTheme, type Theme } from "./ThemeProvider";

/** Builds a themed style object once per theme change, so renders do not allocate new styles. */
export function useThemedStyles<T>(factory: (theme: Theme) => T): T {
  const theme = useTheme();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => factory(theme), [theme.scheme]);
}
