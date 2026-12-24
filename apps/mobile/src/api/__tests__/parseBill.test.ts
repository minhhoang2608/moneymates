import { File } from "expo-file-system";
import { convertFormDataAsync } from "expo/build/winter/fetch/convertFormData";

import { setApiAdapter } from "../adapter";
import { BILL_TIMEOUT_MS, MULTIPART_TIMEOUT_MS } from "../constants";
import { parseBill } from "../parseBill";

afterEach(() => setApiAdapter(null));

function adapterReturning(value: unknown) {
  const postMultipart = jest.fn(async () => value);
  setApiAdapter({ get: jest.fn(), post: jest.fn(), postMultipart } as never);
  return postMultipart;
}

describe("parseBill", () => {
  it("AC5: posts image and categories to /ai/parse-bill", async () => {
    const spy = adapterReturning({
      amount: 345000,
      currency: "VND",
      shop: "Quán",
      date: "2026-11-22",
      category: "Ăn uống",
    });
    const append = jest.spyOn(FormData.prototype, "append");
    const res = await parseBill("file:///b.jpg", ["Ăn uống", "Khác"]);
    const [path, form] = spy.mock.calls[0] as unknown as [string, FormData];
    expect(path).toBe("/ai/parse-bill");
    expect(form.get("categories")).toBe(JSON.stringify(["Ăn uống", "Khác"]));
    expect(form).toBeInstanceOf(FormData);
    expect(append).toHaveBeenCalledWith("image", expect.any(File));
    append.mockRestore();
    expect(res).toEqual({
      amount: 345000,
      currency: "VND",
      shop: "Quán",
      date: "2026-11-22",
      category: "Ăn uống",
      uncertain: [],
      items: [],
      service_fee: null,
      tax: null,
      discount: null,
      other_currency: null,
    });
  });
  it("#810 AC4: the bill request waits 60 s, longer than the server's 45 s", async () => {
    expect(BILL_TIMEOUT_MS).toBe(60000);
    expect(BILL_TIMEOUT_MS).toBeGreaterThan(45000);
    expect(BILL_TIMEOUT_MS).toBeGreaterThan(MULTIPART_TIMEOUT_MS);
    const spy = adapterReturning({ amount: 1, currency: "VND", shop: null, date: null, category: null });
    await parseBill("file:///b.jpg", []);
    expect((spy.mock.calls[0] as unknown[])[2]).toEqual({ timeoutMs: BILL_TIMEOUT_MS });
  });
  it("sends the image as a part Expo's fetch can encode (not a { uri } object)", async () => {
    // The jest File mock has no body; give it the one method Expo's multipart encoder reads.
    const proto = File.prototype as unknown as { bytes?: () => Promise<Uint8Array>; name?: string; type?: string };
    Object.assign(proto, { bytes: async () => new Uint8Array([1, 2, 3]), name: "bill.jpg", type: "image/jpeg" });
    const append = jest.spyOn(FormData.prototype, "append");
    const spy = adapterReturning({ amount: 1, currency: "VND", shop: null, date: null, category: null });
    await parseBill("file:///b.jpg", ["Khác"]);
    const [, form] = spy.mock.calls[0] as unknown as [string, FormData];
    // Expo's fetch encodes the parts it finds in form.entries(); feed it exactly what parseBill appended.
    const parts = append.mock.calls.map((c) => [c[0], c[1]]);
    append.mockRestore();
    (form as unknown as { entries: () => unknown }).entries = () => parts;
    const { body } = await convertFormDataAsync(form, "BOUNDARY");
    const text = Buffer.from(body).toString("latin1");
    expect(text).toContain('name="image"; filename="bill.jpg"');
    expect(text).toContain("content-type: image/jpeg");
    expect(text).not.toContain("[object Object]");
    expect(text).toContain('name="categories"');
  });

  it("normalises bad fields to null", async () => {
    adapterReturning({ amount: 12.5, currency: "VND", shop: " ", date: null, category: "Lạ" });
    expect(await parseBill("u", ["Khác"])).toEqual({
      amount: null,
      currency: "VND",
      shop: null,
      date: null,
      category: null,
      uncertain: [],
      items: [],
      service_fee: null,
      tax: null,
      discount: null,
      other_currency: null,
    });
  });

  it.each([
    [
      ["date", "tax", "amount", 1, "date"],
      ["amount", "date"],
    ],
    ["date", []],
    [undefined, []],
  ])("uncertain %j becomes %j", async (uncertain, expected) => {
    adapterReturning({ amount: 1000, currency: "VND", shop: null, date: null, category: null, uncertain });
    expect((await parseBill("u", ["Khác"])).uncertain).toEqual(expected);
  });

  it("keeps the readable items and amounts only", async () => {
    adapterReturning({
      items: [{ name: " Phở ", amount: 50000 }, { name: "", amount: 1 }, { name: "Trà", amount: 1.5 }, null, "x"],
      service_fee: 5000,
      tax: -1,
      discount: "20000",
    });
    expect(await parseBill("u", ["Khác"])).toMatchObject({
      items: [{ name: "Phở", amount: 50000 }],
      service_fee: 5000,
      tax: null,
      discount: null,
      other_currency: null,
    });
    adapterReturning({ items: "none" });
    expect((await parseBill("u", ["Khác"])).items).toEqual([]);
  });

  it("#903 AC1: a USD group sends currency and decimals; a VND group sends neither", async () => {
    const spy = adapterReturning({ amount: 4235, currency: "USD", items: [{ name: "Burger", amount: 1500 }] });
    const res = await parseBill("file:///b.jpg", ["Khác"], { code: "USD", minorDigits: 2 });
    const form = (spy.mock.calls[0] as unknown as [string, FormData])[1];
    expect(form.get("currency")).toBe("USD");
    expect(form.get("decimals")).toBe("2");
    expect(res.amount).toBe(4235);
    expect(res.items).toEqual([{ name: "Burger", amount: 1500 }]);

    const vnd = adapterReturning({ amount: 50000, currency: "VND" });
    await parseBill("file:///b.jpg", ["Khác"], { code: "VND", minorDigits: 0 });
    const vndForm = (vnd.mock.calls[0] as unknown as [string, FormData])[1];
    expect(vndForm.get("currency")).toBeNull();
    expect(vndForm.get("decimals")).toBeNull();
  });

  it("#903 AC2: another currency empties every amount, even a stray one", async () => {
    adapterReturning({
      amount: 999,
      currency: "USD",
      other_currency: "THB",
      items: [{ name: "x", amount: 5 }],
      service_fee: 1,
      tax: 2,
      discount: 3,
    });
    const res = await parseBill("file:///b.jpg", ["Khác"], { code: "USD", minorDigits: 2 });
    expect(res).toMatchObject({
      other_currency: "THB",
      amount: null,
      items: [],
      service_fee: null,
      tax: null,
      discount: null,
    });
  });
});
