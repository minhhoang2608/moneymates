import { ApiError } from "../../api/errors";

export type MateAiFailure = "offline" | "timeout" | "unavailable" | "rate_limited" | "cancelled";

/** Why Mate's live AI did not answer. Only a phone that is really offline gets the offline text. */
export function mateAiFailure(err: unknown, online: boolean): MateAiFailure {
  if (err instanceof ApiError && err.code === "cancelled") return "cancelled";
  if (!online) return "offline";
  if (err instanceof ApiError) {
    if (err.code === "timeout") return "timeout";
    if (err.code === "quota_exceeded" || err.status === 429) return "rate_limited";
  }
  return "unavailable";
}
