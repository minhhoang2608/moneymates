import * as Sharing from "expo-sharing";
import { releaseCapture } from "react-native-view-shot";

import { SHARED_FILE_TTL_MS, shareViewAsImage } from "../viewImage";

const URI = "file:///cache/capture.png";
const release = releaseCapture as jest.Mock;

beforeEach(() => {
  jest.useFakeTimers();
  release.mockClear();
});
afterEach(() => jest.useRealTimers());

describe("shareViewAsImage deletes its temporary file (#585)", () => {
  it("after sharing, once the receiving app had time to read it", async () => {
    await expect(shareViewAsImage({ current: null }, "x")).resolves.toBe("shared");
    expect(release).not.toHaveBeenCalled();
    jest.advanceTimersByTime(SHARED_FILE_TTL_MS);
    expect(release).toHaveBeenCalledWith(URI);
  });

  it("at once when sharing fails or is not available", async () => {
    (Sharing.shareAsync as jest.Mock).mockRejectedValueOnce(new Error("no"));
    await expect(shareViewAsImage({ current: null }, "x")).rejects.toThrow("no");
    expect(release).toHaveBeenCalledTimes(1);
    (Sharing.isAvailableAsync as jest.Mock).mockResolvedValueOnce(false);
    await expect(shareViewAsImage({ current: null }, "x")).resolves.toBe("unavailable");
    expect(release).toHaveBeenCalledTimes(2);
  });
});
