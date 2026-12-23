import { ApiError, type ApiErrorCode } from "@/api/errors";

import { mateAiFailure } from "../aiErrors";

describe("mateAiFailure", () => {
  it.each([
    ["timeout", "timeout"],
    ["quota_exceeded", "rate_limited"],
    ["ai_unavailable", "unavailable"],
    ["network", "unavailable"],
    ["http_error", "unavailable"],
    ["not_configured", "unavailable"],
    ["ai_disabled", "unavailable"],
    ["invalid_input", "unavailable"],
    ["cancelled", "cancelled"],
  ] as [ApiErrorCode, string][])("online %s → %s", (code, kind) => {
    expect(mateAiFailure(new ApiError(code), true)).toBe(kind);
  });

  it("a 429 status is rate limited whatever the code", () => {
    expect(mateAiFailure(new ApiError("http_error", 429), true)).toBe("rate_limited");
  });

  it("a plain error while online is unavailable", () => {
    expect(mateAiFailure(new Error("boom"), true)).toBe("unavailable");
  });

  it.each(["timeout", "network", "ai_unavailable", "quota_exceeded"] as ApiErrorCode[])(
    "offline %s → offline",
    (code) => {
      expect(mateAiFailure(new ApiError(code), false)).toBe("offline");
    },
  );

  it("a cancel is never reported as offline", () => {
    expect(mateAiFailure(new ApiError("cancelled"), false)).toBe("cancelled");
  });
});
