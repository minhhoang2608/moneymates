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

describe("message buttons", () => {
  const ask = async (run: () => Promise<{ text: string }[] | null>, echo?: boolean) => {
    setSubmitHandler(async () => [{ text: "?", actions: [{ label: "An", echo, run }] }]);
    await useMate.getState().submit("x");
    return useMate.getState().messages.at(-1)!.id;
  };

  it("an answer shows as the user's message, then the reply, and the buttons go away", async () => {
    const id = await ask(async () => [{ text: "ok" }], true);
    await useMate.getState().act(id, 0);
    const { messages, status } = useMate.getState();
    expect(messages.slice(1).map((m) => [m.kind, m.text])).toEqual([
      ["mate", "?"],
      ["user", "An"],
      ["mate", "ok"],
    ]);
    expect(messages[1].actions).toBeUndefined();
    expect(status).toBe("idle");
  });

  it("the buttons stay when nothing was decided or the action failed", async () => {
    const id = await ask(async () => null);
    await useMate.getState().act(id, 0);
    expect(useMate.getState().messages).toHaveLength(2);
    expect(useMate.getState().messages[1].actions).toHaveLength(1);
    const failing = await ask(async () => {
      throw new Error("boom");
    }, true);
    await useMate.getState().act(failing, 0);
    expect(useMate.getState().messages.at(-1)?.kind).toBe("error");
    expect(useMate.getState().messages.find((m) => m.id === failing)?.actions).toHaveLength(1);
  });

  it("ideas under a reply go away with the next message, other buttons stay", async () => {
    const actions = [{ label: "Ý khác", echo: true, run: async () => [{ text: "ok" }] }];
    setSubmitHandler(async (s) => [{ text: s, actions, suggests: s === "idea" }]);
    await useMate.getState().submit("question");
    await useMate.getState().submit("idea");
    const buttons = () => useMate.getState().messages.map((m) => m.actions?.length ?? 0);
    expect(buttons()).toEqual([0, 1, 0, 1]);
    await useMate.getState().submit("next");
    expect(buttons()).toEqual([0, 1, 0, 0, 0, 1]);
  });
});

describe("the slow state", () => {
  it("actSlow runs a button while the request is pending, and the answer clears the message", async () => {
    let release: (v: { text: string }[]) => void = () => {};
    setSubmitHandler(() => new Promise((r) => (release = r)));
    const run = jest.fn(async () => null);
    const p = useMate.getState().submit("x");
    useMate.getState().setSlow({ text: "Mình vẫn đang nghĩ", actions: [{ label: "Huỷ", run }] });
    expect(useMate.getState().status).toBe("processing");
    await useMate.getState().actSlow(0);
    expect(run).toHaveBeenCalledTimes(1);
    expect(useMate.getState().slow).toBeNull();
    useMate.getState().setSlow({ text: "again" });
    release([{ text: "ok" }]);
    await p;
    expect(useMate.getState().slow).toBeNull();
  });
});
