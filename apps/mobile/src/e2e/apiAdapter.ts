import { ApiError } from "@/api/errors";
import type { ApiAdapter } from "@/api/adapter";
import type { RequestOptions } from "@/api/constants";

type Fixture = unknown | ApiError | ((body: unknown, opts: RequestOptions) => unknown);

const fixtures = new Map<string, Fixture>();

/** Later tickets register canned responses for "METHOD path". */
export function registerE2eApiFixture(method: "GET" | "POST", path: string, value: Fixture): void {
  fixtures.set(`${method} ${path}`, value);
}

export function clearE2eApiFixtures(): void {
  fixtures.clear();
}

/** Never touches the network: unknown routes fail like a network error. */
export function createE2eApiAdapter(): ApiAdapter {
  const answer = async <T>(method: string, path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> => {
    const key = `${method} ${path}`;
    if (!fixtures.has(key)) throw new ApiError("network");
    const value = fixtures.get(key);
    if (value instanceof ApiError) throw value;
    const result =
      typeof value === "function" ? (value as (b: unknown, o: RequestOptions) => unknown)(body, opts) : value;
    return (await result) as T;
  };
  return {
    get: (path) => answer("GET", path),
    post: (path, body, opts) => answer("POST", path, body, opts),
    postMultipart: (path, form, opts) => answer("POST", path, form, opts),
  };
}
