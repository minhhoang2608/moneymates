import { useDataVersion } from "@/stores/dataVersion";

/** Repository methods that only read. Every other method counts as a write, so a new write is tracked by default. */
const READ =
  /^(get|list|count|total|find|my|has|is|latest|spent|groupTotal|last|recap|unconverted|validate|export|assert|check|unconverted)/;

export function isReadMethod(name: string): boolean {
  return READ.test(name);
}

/** Wraps one repository: after a write method resolves, `dataVersion` is bumped. Reads and failed writes are not. */
export function trackWrites<T extends object>(
  repo: T,
  onWrite: () => void = () => useDataVersion.getState().bump(),
): T {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(repo)) {
    if (typeof value !== "function" || isReadMethod(name)) {
      out[name] = value;
      continue;
    }
    out[name] = (...args: unknown[]) => {
      const result = (value as (...a: unknown[]) => unknown).apply(repo, args);
      if (result && typeof (result as Promise<unknown>).then === "function") {
        return (result as Promise<unknown>).then((r) => {
          onWrite();
          return r;
        });
      }
      onWrite();
      return result;
    };
  }
  return out as T;
}

/** Wraps every repository of the set. */
export function trackAllWrites<R extends Record<string, object>>(repos: R): R {
  return Object.fromEntries(Object.entries(repos).map(([k, r]) => [k, trackWrites(r)])) as R;
}

const scopes = new WeakMap<object, number>();
let nextScope = 1;

/** A number that is unique per repository set, so cached reads of one database never serve another one. */
export function repoScope(repos: object): number {
  let id = scopes.get(repos);
  if (id === undefined) {
    id = nextScope++;
    scopes.set(repos, id);
  }
  return id;
}
