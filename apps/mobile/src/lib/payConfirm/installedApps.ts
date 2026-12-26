import type { PayApp } from "./apps";

/**
 * Ids of the installed apps. With `hasPackage` (Android) an app whose package is known is answered by the package
 * manager alone; if that check throws, or no package is known, the URL scheme probe decides. A probe that throws
 * counts as "not installed". Pure: both checks are injected.
 */
export async function detectInstalledApps(
  apps: PayApp[],
  canOpen: (url: string) => Promise<boolean>,
  hasPackage?: (pkg: string) => Promise<boolean>,
): Promise<string[]> {
  const found = await Promise.all(
    apps.map(async (a) => {
      if (hasPackage && a.androidPackage) {
        try {
          return (await hasPackage(a.androidPackage)) ? a.id : null;
        } catch {
          // fall through to the scheme probe
        }
      }
      if (!a.scheme) return null;
      try {
        return (await canOpen(`${a.scheme}://`)) ? a.id : null;
      } catch {
        return null;
      }
    }),
  );
  return found.filter((id): id is string => id !== null);
}
