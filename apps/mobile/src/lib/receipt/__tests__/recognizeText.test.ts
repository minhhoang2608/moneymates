import { manipulateAsync } from "expo-image-manipulator";
import { extractTextFromImage } from "expo-text-extractor";

import fixture from "../../../../e2e/fixtures/receipt-text.json";
import { parseReceipt } from "../parseReceipt";
import { ReceiptReadError } from "../readError";
import { recognizeText } from "../recognizeText";

const mockExtract = extractTextFromImage as jest.Mock;

beforeEach(() => {
  mockExtract.mockReset().mockResolvedValue([]);
});

describe("recognizeText", () => {
  it("returns lines in order with diacritics intact", async () => {
    const lines = ["Chuyển tiền thành công", "Số tiền: 55.000 VND"];
    mockExtract.mockResolvedValue(lines);
    expect((await recognizeText("file:///a.jpg")).map((l) => l.text)).toEqual(lines);
    expect(mockExtract).toHaveBeenCalledWith("/a.jpg");
  });

  it("returns [] for a blank image", async () => {
    expect(await recognizeText("file:///a.jpg")).toEqual([]);
    mockExtract.mockResolvedValue(["  ", "", "\n"]);
    expect(await recognizeText("file:///a.jpg")).toEqual([]);
  });

  it("splits multi-line strings, drops empty lines and normalises to NFC", async () => {
    mockExtract.mockResolvedValue(["a\n\n b ", "Chuyển".normalize("NFD")]);
    const out = await recognizeText("file:///a.jpg");
    expect(out.map((l) => l.text)).toEqual(["a", "b", "Chuyển"]);
    expect(out[2].text).toBe("Chuyển".normalize("NFC"));
  });

  it("AC1: a failure is an error, not an empty result", async () => {
    mockExtract.mockRejectedValue(new Error("secret /sdcard/momo.png"));
    await expect(recognizeText("file:///a.jpg")).rejects.toMatchObject({ code: "recognize-failed" });
    mockExtract.mockReset().mockImplementation(() => {
      throw new Error("sync");
    });
    await expect(recognizeText("file:///a.jpg")).rejects.toBeInstanceOf(ReceiptReadError);
    mockExtract.mockReset().mockResolvedValue("nope");
    await expect(recognizeText("file:///a.jpg")).rejects.toMatchObject({ code: "bad-result" });
    const off = { recognize: async () => Promise.reject(new ReceiptReadError("unsupported")) };
    await expect(recognizeText("file:///a.jpg", { recognizer: off })).rejects.toMatchObject({ code: "unsupported" });
  });

  it("AC2: logs only the code and attempt, never the uri, message or text", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    mockExtract.mockRejectedValue(new Error("boom /sdcard/private.png"));
    await expect(recognizeText("file:///private.png")).rejects.toBeInstanceOf(ReceiptReadError);
    expect(warn).toHaveBeenCalledWith("receipt: text recognition failed", { code: "recognize-failed", attempt: 1 });
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/private|boom|sdcard/);
    warn.mockRestore();
  });

  it("AC4: retries on a re-encoded JPEG copy when the first read fails", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    mockExtract.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(["Số tiền 5.000"]);
    expect((await recognizeText("file:///a.png")).map((l) => l.text)).toEqual(["Số tiền 5.000"]);
    expect(manipulateAsync).toHaveBeenCalledWith(
      "file:///a.png",
      expect.any(Array),
      expect.objectContaining({ format: "jpeg" }),
    );
    expect(mockExtract).toHaveBeenLastCalledWith("/a.png#compressed");
  });

  it("AC4: an empty first read is retried; both empty gives []; both failing throws", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    mockExtract.mockResolvedValueOnce([]).mockResolvedValueOnce(["ok"]);
    expect((await recognizeText("file:///a.png")).map((l) => l.text)).toEqual(["ok"]);
    mockExtract.mockReset().mockResolvedValue([]);
    expect(await recognizeText("file:///a.png")).toEqual([]);
    mockExtract.mockReset().mockRejectedValue(new Error("x"));
    await expect(recognizeText("file:///a.png")).rejects.toBeInstanceOf(ReceiptReadError);
  });

  it("an empty uri is an open failure without calling the library", async () => {
    await expect(recognizeText("  ")).rejects.toMatchObject({ code: "open-failed" });
    expect(mockExtract).not.toHaveBeenCalled();
  });

  it("makes no network call", async () => {
    const f = jest.spyOn(global, "fetch").mockImplementation(async () => new Response());
    const xhr = { open: jest.fn() };
    const prev = (global as { XMLHttpRequest?: unknown }).XMLHttpRequest;
    (global as { XMLHttpRequest?: unknown }).XMLHttpRequest = function () {
      xhr.open();
    };
    mockExtract.mockResolvedValueOnce(["x"]);
    await recognizeText("file:///a.jpg");
    await recognizeText("file:///a.jpg");
    mockExtract.mockRejectedValueOnce(new Error("e"));
    await recognizeText("file:///a.jpg");
    expect(f).not.toHaveBeenCalled();
    expect(xhr.open).not.toHaveBeenCalled();
    f.mockRestore();
    (global as { XMLHttpRequest?: unknown }).XMLHttpRequest = prev;
  });

  describe("E2E fake", () => {
    const old = process.env.EXPO_PUBLIC_E2E;
    beforeAll(() => {
      process.env.EXPO_PUBLIC_E2E = "1";
    });
    afterAll(() => {
      if (old === undefined) delete process.env.EXPO_PUBLIC_E2E;
      else process.env.EXPO_PUBLIC_E2E = old;
    });

    it("returns fixture lines for the fixture image only", async () => {
      const lines = await recognizeText(fixture.imageUri);
      const texts = lines.map((l) => l.text);
      expect(texts).toEqual(fixture.lines);
      expect(parseReceipt(texts).amount).toBe(55000);
      expect(await recognizeText("file:///other.jpg")).toEqual([]);
      expect(mockExtract).not.toHaveBeenCalled();
    });
  });

  it("AC1: boxed lines keep their text and box (NFC, trimmed); bad items are dropped", async () => {
    const box = { x: 1, y: 2, width: 30, height: 10 };
    mockExtract.mockResolvedValue([
      { text: " Chuyển\nkhoản ".normalize("NFD"), box },
      { text: "no box" },
      { text: "bad box", box: { x: "a" } },
      { text: "  ", box },
      { nope: 1 },
      7,
    ]);
    expect(await recognizeText("file:///a.jpg")).toEqual([
      { text: "Chuyển khoản".normalize("NFC"), box },
      { text: "no box" },
      { text: "bad box" },
    ]);
  });
});
