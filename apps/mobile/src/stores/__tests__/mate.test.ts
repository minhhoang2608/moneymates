import { setSubmitHandler, useMate } from "../mate";

beforeEach(() => {
  useMate.getState().reset();
  setSubmitHandler(null);
});

describe("mate store", () => {
  it("ignores empty input", async () => {
    await useMate.getState().submit("   ");
    expect(useMate.getState().messages).toHaveLength(0);
  });

  it("appends the user message, shows processing, then appends replies", async () => {
    let release: (v: { text: string }[]) => void = () => {};
    setSubmitHandler(() => new Promise((r) => (release = r)));
    const p = useMate.getState().submit("  An trả lẩu 800k ");
    expect(useMate.getState().status).toBe("processing");
    expect(useMate.getState().messages.map((m) => [m.kind, m.text])).toEqual([["user", "An trả lẩu 800k"]]);
    release([{ text: "ok" }, { text: "xong" }]);
    await p;
    expect(useMate.getState().status).toBe("idle");
    expect(useMate.getState().messages.map((m) => m.kind)).toEqual(["user", "mate", "mate"]);
  });

  it("adds an error bubble when the handler throws", async () => {
    setSubmitHandler(async () => {
      throw new Error("boom");
    });
    await useMate.getState().submit("x");
    const last = useMate.getState().messages.at(-1);
    expect(last?.kind).toBe("error");
    expect(useMate.getState().status).toBe("idle");
  });

  it("clears the draft on submit and the default handler adds no reply", async () => {
    useMate.getState().setDraft("hi");
    await useMate.getState().submit("hi");
    expect(useMate.getState().draft).toBe("");
    expect(useMate.getState().messages).toHaveLength(1);
  });
});
