/** Short git hash only: anything else (a path, a user name, a branch) is dropped. */
const BUILD_SHA = /^[0-9a-f]{7,12}$/;

export function cleanBuildSha(value: unknown): string {
  const sha = typeof value === "string" ? value.trim() : "";
  return BUILD_SHA.test(sha) ? sha : "";
}

/** "1.1.0 (30d8407)", or just "1.1.0" when the commit is unknown. */
export function formatVersion(version: string, buildSha?: unknown): string {
  const sha = cleanBuildSha(buildSha);
  return sha ? `${version} (${sha})` : version;
}
