/** Test helper: records every repository method call as "<repo>.<method>", to prove what a screen does (not) read. */
export const repoCalls: string[] = [];

export function countCalls(name: string): number {
  return repoCalls.filter((c) => c === name).length;
}

/** Wraps every `create*Repository` factory of the module so its methods are recorded in `repoCalls`. */
export function spiedRepositories<T extends Record<string, unknown>>(actual: T): T {
  const out: Record<string, unknown> = { ...actual };
  for (const [key, factory] of Object.entries(actual)) {
    const m = /^create(.+)Repository$/.exec(key);
    if (!m || typeof factory !== "function") continue;
    out[key] = (...args: unknown[]) => {
      const repo = (factory as (...a: unknown[]) => Record<string, unknown>)(...args);
      return Object.fromEntries(
        Object.entries(repo).map(([name, fn]) =>
          typeof fn === "function"
            ? [
                name,
                (...a: unknown[]) => {
                  repoCalls.push(`${m[1]}.${name}`);
                  return (fn as (...x: unknown[]) => unknown).apply(repo, a);
                },
              ]
            : [name, fn],
        ),
      );
    };
  }
  return out as T;
}
