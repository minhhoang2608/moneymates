import { execFileSync } from "node:child_process";

import type { ConfigContext, ExpoConfig } from "expo/config";

/** Same rule as `src/lib/version`: Expo's config loader can't import app TypeScript. */
const BUILD_SHA = /^[0-9a-f]{7,12}$/;

function cleanBuildSha(value = ""): string {
  const sha = value.trim();
  return BUILD_SHA.test(sha) ? sha : "";
}

function gitSha(): string {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: __dirname,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return ""; // No git or no checkout: the app shows the version alone.
  }
}

/** Everything static lives in app.json. This only adds the commit the app is built from. */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  extra: {
    ...config.extra,
    buildSha: cleanBuildSha(process.env.EXPO_PUBLIC_BUILD_SHA) || cleanBuildSha(gitSha()),
  },
});
