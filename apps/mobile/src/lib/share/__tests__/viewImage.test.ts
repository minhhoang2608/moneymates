import { File } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { shareViewAsImage } from "../viewImage";

jest.mock("@/e2e/isE2E", () => ({ isE2E: jest.fn(() => false) }));
jest.mock("@/e2e/shareSheet", () => ({ showE2eShareSheet: jest.fn() }));

const { isE2E } = jest.requireMock("@/e2e/isE2E") as { isE2E: jest.Mock };
const URI = "file:///cache/capture.png";
let del: jest.SpyInstance;

beforeEach(() => {
  isE2E.mockReturnValue(false);
  (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(true);
  (Sharing.shareAsync as jest.Mock).mockResolvedValue(undefined);
  del = jest.spyOn(File.prototype, "delete").mockImplementation(() => {});
});
afterEach(() => del.mockRestore());

const deletedUris = () => del.mock.contexts.map((c) => (c as { uri: string }).uri);

describe("shareViewAsImage temp file", () => {
  it("is deleted after the share sheet closes", async () => {
    await expect(shareViewAsImage({} as never, "x")).resolves.toBe("shared");
    expect(deletedUris()).toEqual([URI]);
  });

  it("is deleted when sharing fails, and the error is rethrown", async () => {
    (Sharing.shareAsync as jest.Mock).mockRejectedValue(new Error("boom"));
    await expect(shareViewAsImage({} as never, "x")).rejects.toThrow("boom");
    expect(deletedUris()).toEqual([URI]);
  });

  it("is deleted in E2E mode", async () => {
    isE2E.mockReturnValue(true);
    await expect(shareViewAsImage({} as never, "x")).resolves.toBe("shared");
    expect(deletedUris()).toEqual([URI]);
  });

  it("is deleted when sharing is unavailable", async () => {
    (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(false);
    await expect(shareViewAsImage({} as never, "x")).resolves.toBe("unavailable");
    expect(deletedUris()).toEqual([URI]);
  });

  it("a throwing delete does not change the result", async () => {
    del.mockImplementation(() => {
      throw new Error("gone");
    });
    await expect(shareViewAsImage({} as never, "x")).resolves.toBe("shared");
  });
});
