import * as extractor from "expo-text-extractor";

import { createNativeTextRecognizer, normaliseImageUri } from "../nativeTextRecognizer";

const mockExtract = extractor.extractTextFromImage as jest.Mock;

describe("normaliseImageUri", () => {
  it("turns file:// into a decoded absolute path", () => {
    expect(normaliseImageUri("file:///a%20b.png")).toBe("/a b.png");
    expect(normaliseImageUri("file:///bad%zz.png")).toBe("/bad%zz.png");
  });
  it("keeps content:// and bare paths", () => {
    expect(normaliseImageUri("content://x/1")).toBe("content://x/1");
    expect(normaliseImageUri("/data/a.png")).toBe("/data/a.png");
  });
});

describe("createNativeTextRecognizer", () => {
  it("passes the normalised uri to the library", async () => {
    mockExtract.mockResolvedValueOnce(["a"]);
    expect(await createNativeTextRecognizer().recognize("file:///a.jpg")).toEqual(["a"]);
    expect(mockExtract).toHaveBeenCalledWith("/a.jpg");
  });

  it("throws when text recognition is unsupported", async () => {
    jest.resetModules();
    jest.doMock("expo-text-extractor", () => ({ isSupported: false, extractTextFromImage: jest.fn() }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createNativeTextRecognizer: create } = require("../nativeTextRecognizer");
    await expect(create().recognize("/a.jpg")).rejects.toMatchObject({ code: "unsupported" });
    jest.dontMock("expo-text-extractor");
  });

  it("AC1: uses the ReceiptOcr module when present and returns boxes", async () => {
    jest.resetModules();
    jest.doMock("expo-text-extractor", () => ({ isSupported: true, extractTextFromImage: jest.fn() }));
    const recognize = jest.fn(async () => [{ text: "Số tiền", x: 5, y: 6, width: 70, height: 12 }]);
    jest.doMock("../../../../modules/receipt-ocr", () => ({ loadReceiptOcr: () => ({ recognize }) }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createNativeTextRecognizer: create } = require("../nativeTextRecognizer");
    expect(await create().recognize("file:///a%20b.jpg")).toEqual([
      { text: "Số tiền", box: { x: 5, y: 6, width: 70, height: 12 } },
    ]);
    expect(recognize).toHaveBeenCalledWith("/a b.jpg");
    jest.dontMock("../../../../modules/receipt-ocr");
    jest.dontMock("expo-text-extractor");
  });
});
