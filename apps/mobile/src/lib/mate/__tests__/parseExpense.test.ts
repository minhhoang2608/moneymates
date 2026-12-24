import type { MateGroup } from "../groupDetect";
import { parseMateExpense } from "../parseExpense";
import type { MateCtx } from "../parseExpense";

const mk = (id: string, name: string, names: string[]): MateGroup => ({
  id,
  name,
  members: names.map((n, i) => ({ id: `${id}-${i}`, name: n, isMe: i === 0 })),
});
const dalat = mk("g1", "Đà Lạt 12/2026", ["Tôi", "An", "Bình", "Chi"]);
const longan = mk("g2", "Long An 01/2027", ["Tôi", "An", "Hà"]);
const categories = [
  { id: "c-food", name: "Ăn uống", type: "expense" },
  { id: "c-cafe", name: "Cà phê", type: "expense" },
];
const ctx = (over: Partial<MateCtx> = {}): MateCtx => ({
  groups: [dalat, longan],
  currentGroupId: "g1",
  categories,
  now: new Date(2026, 11, 23, 10, 0, 0),
  ...over,
});

describe("parseMateExpense", () => {
  it("AC1: payer, amount, name and equal split", () => {
    const r = parseMateExpense("An trả lẩu 800k", ctx());
    expect(r.kind).toBe("ready");
    if (r.kind !== "ready") return;
    expect(r.draft).toMatchObject({
      amount: 800000,
      name: "lẩu",
      payerId: "g1-1",
      groupId: "g1",
      currency: "VND",
      groupSwitched: false,
      date: "2026-12-23",
    });
    expect(r.draft.split).toEqual({ mode: "equal", memberIds: ["g1-0", "g1-1", "g1-2", "g1-3"] });
    expect(r.reply).toBeNull();
  });

  it("defaults the payer to me and parses 1tr2", () => {
    const a = parseMateExpense("phở 50k", ctx());
    expect(a.kind === "ready" && a.draft.payerId).toBe("g1-0");
    const b = parseMateExpense("Mình trả khách sạn 1tr2", ctx());
    expect(b.kind === "ready" && b.draft.amount).toBe(1200000);
    expect(b.kind === "ready" && b.draft.payerId).toBe("g1-0");
  });

  it("AC2: group prefix switches group", () => {
    const r = parseMateExpense("Trip Long An, An trả lẩu 800k", ctx());
    expect(r.kind).toBe("ready");
    if (r.kind !== "ready") return;
    expect(r.draft.groupId).toBe("g2");
    expect(r.draft.groupSwitched).toBe(true);
    expect(r.draft.name).toBe("lẩu");
    expect(r.reply).toBe("Đã chuyển sang Long An 01/2027");
  });

  it("AC2: same-group prefix gives no switch reply", () => {
    const r = parseMateExpense("Nhóm Đà Lạt, phở 50k", ctx());
    expect(r.kind === "ready" && r.reply).toBeNull();
    expect(r.kind === "ready" && r.draft.groupSwitched).toBe(false);
  });

  it("AC2: bare mention of another group is ambiguous", () => {
    const r = parseMateExpense("Mình đổ xăng đi Long An 200k", ctx());
    expect(r.kind).toBe("ambiguous_group");
    if (r.kind !== "ambiguous_group") return;
    expect(r.reply).toBe("Bạn muốn ghi vào nhóm Đà Lạt hay Long An?");
    expect(r.options.map((g) => g.id)).toEqual(["g1", "g2"]);
  });

  it("AC2: unknown group", () => {
    const r = parseMateExpense("Trip Vũng Tàu, An trả lẩu 800k", ctx());
    expect(r).toMatchObject({
      kind: "unknown_group",
      createLabel: "Tạo nhóm Vũng Tàu",
      otherLabel: "Chọn nhóm khác",
      reply: "Bạn chưa có nhóm Vũng Tàu. Ghi khoản này vào đâu?",
    });
  });

  it("AC3: needs_amount keeps the user's wording", () => {
    const r = parseMateExpense("Cà phê Tùng", ctx());
    expect(r.kind).toBe("needs_amount");
    if (r.kind !== "needs_amount") return;
    expect(r.reply).toBe("Cà phê Tùng hết bao nhiêu vậy bạn?");
  });

  it("AC3: payer not in the group", () => {
    const r = parseMateExpense("Dũng trả lẩu 800k", ctx());
    expect(r.kind).toBe("needs_payer");
    if (r.kind !== "needs_payer") return;
    expect(r.addLabel).toBe("Thêm Dũng");
    expect(r.reply).toBe("Nhóm này chưa có Dũng. Ai là người trả?");
    expect(r.options).toEqual(dalat.members);
    expect(r.partial.amount).toBe(800000);
  });

  it("AC4: no group", () => {
    const r = parseMateExpense("phở 50k", ctx({ groups: [], currentGroupId: null }));
    expect(r).toMatchObject({
      kind: "no_group",
      reply: "Bạn chưa có nhóm nào. Tạo nhóm trước, rồi mình ghi khoản này vào đó.",
      actionLabel: "Tạo nhóm",
    });
  });

  it("AC5: sentences the rules cannot parse", () => {
    for (const s of ["lẩu 200k 300k", "abc", "", "800k"]) {
      expect(parseMateExpense(s, ctx()).kind).toBe("needs_ai");
    }
  });

  it("AC5: parses in under 50 ms", () => {
    for (let i = 0; i < 20; i++) parseMateExpense("An trả lẩu 800k", ctx());
    let max = 0;
    for (let i = 0; i < 100; i++) {
      const t = performance.now();
      parseMateExpense("An trả lẩu 800k", ctx());
      max = Math.max(max, performance.now() - t);
    }
    expect(max).toBeLessThanOrEqual(50);
  });

  it("AC7: day words are not part of the name", () => {
    const cases: [string, string][] = [
      ["hôm qua An trả lẩu 800k", "2026-12-22"],
      ["An trả lẩu 800k hôm nay", "2026-12-23"],
      ["hôm kia An trả lẩu 800k", "2026-12-21"],
      ["ngày 20/12 An trả lẩu 800k", "2026-12-20"],
      ["ngày 25/12 An trả lẩu 800k", "2026-12-23"],
      ["An trả lẩu 800k", "2026-12-23"],
    ];
    for (const [s, date] of cases) {
      const r = parseMateExpense(s, ctx());
      expect(r.kind).toBe("ready");
      if (r.kind !== "ready") continue;
      expect(r.draft.name).toBe("lẩu");
      expect(r.draft.date).toBe(date);
    }
  });
});

describe("amounts in words (#731)", () => {
  it.each([
    "hôm bữa ăn sáng ở quán góc đường tốn hai trăm ba chục ngàn mình ứng trước",
    "hom bua an sang o quan goc duong ton hai tram ba chuc ngan minh ung truoc",
  ])("AC4: %s → ready draft paid by me", (text) => {
    const r = parseMateExpense(text, ctx());
    expect(r.kind).toBe("ready");
    if (r.kind !== "ready") return;
    expect(r.draft.amount).toBe(230000);
    expect(r.draft.payerId).toBe("g1-0");
    expect(r.draft.name).not.toMatch(/ung|ứng|ton|tốn|chuc|chục/);
  });

  it("AC3: an ambiguous amount asks and never guesses", () => {
    for (const s of ["ăn sáng hai trăm", "ăn sáng hai trăm ba"]) {
      const r = parseMateExpense(s, ctx());
      expect(r.kind).toBe("needs_ai");
      expect(JSON.stringify(r)).not.toContain("200000");
    }
  });
});

describe("meal words and bill category (#786)", () => {
  it.each([
    "hôm bữa ăn sáng ở quán góc đường tốn hai trăm ba chục ngàn mình ứng trước",
    "hom bua an sang o quan goc duong ton hai tram ba chuc ngan minh ung truoc",
    "ăn trưa 90k",
    "an toi 120k",
  ])("%s → Ăn uống", (text) => {
    const r = parseMateExpense(text, ctx());
    expect(r.kind).toBe("ready");
    if (r.kind === "ready") expect(r.draft.categoryId).toBe("c-food");
  });

  it("keeps Binh tra tien nuoc as a bill", () => {
    const r = parseMateExpense("Binh tra tien nuoc 90k chia cho Binh va Chi", {
      ...ctx(),
      categories: [...categories, { id: "c-bill", name: "Hoá đơn", type: "expense" }],
    });
    expect(r.kind).toBe("ready");
    if (r.kind === "ready") expect(r.draft.categoryId).toBe("c-bill");
  });
});

describe("who shares (#712)", () => {
  const run = (t: string) => parseMateExpense(t, ctx());
  const [me, an, binh, chi] = dalat.members.map((m) => m.id);

  it("unaccented sentence from the report splits between Bình and Chi", () => {
    const r = run("hom qua Binh tra tien taxi het 240 nghin chia cho Binh va Chi thoi");
    expect(r.kind).toBe("ready");
    if (r.kind !== "ready") return;
    expect(r.draft).toMatchObject({ amount: 240000, payerId: binh, name: "tien taxi", date: "2026-12-22" });
    expect(r.draft.split.memberIds).toEqual([binh, chi]);
  });

  it.each([
    ["Bình trả taxi 240k chia cho Bình và Chi", binh, [binh, chi], "taxi"],
    ["An trả lẩu 300k chỉ mình và An thôi", an, [me, an], "lẩu"],
    ["An trả taxi 90k chia cho Bình và Chi", an, [binh, chi], "taxi"],
    ["An trả lẩu 300k chia cho Bình, Chi", an, [binh, chi], "lẩu"],
  ])("%s", (text, payerId, ids, name) => {
    const r = run(text);
    expect(r.kind).toBe("ready");
    if (r.kind !== "ready") return;
    expect(r.draft.payerId).toBe(payerId);
    expect(r.draft.split.memberIds).toEqual(ids);
    expect(r.draft.name).toBe(name);
  });

  it("opens the form when a named sharer is not a member", () => {
    expect(run("taxi 100k chia cho Bình, Chi và Dũng").kind).toBe("needs_form");
  });

  it("splits between the members named after mỗi", () => {
    const r = run("An trả lẩu 60k mỗi Bình và Chi");
    expect(r.kind).toBe("ready");
    if (r.kind === "ready") expect(r.draft.split.memberIds).toEqual([binh, chi]);
  });

  it("does not read mỗi người or mới as a share clause", () => {
    for (const t of ["ăn trưa mỗi người 50k", "taxi mới ra 100k"]) {
      const r = run(t);
      expect(r.kind).toBe("ready");
      if (r.kind !== "ready") continue;
      expect(r.draft.split.memberIds).toHaveLength(4);
      expect(r.draft.name).not.toBe("");
    }
  });

  it("treats group-wide chia clauses as the default split and drops them from the name", () => {
    for (const t of [
      "ăn lẩu 300k chia 3 người",
      "taxi 90k chia đều cả nhóm",
      "taxi 90k chia đều mọi người",
      "taxi 90k chia nhau",
    ]) {
      const r = run(t);
      expect(r.kind).toBe("ready");
      if (r.kind !== "ready") continue;
      expect(r.draft.split.memberIds).toHaveLength(4);
      expect(r.draft.name).not.toMatch(/chia|nhóm|người|nhau/i);
      expect(r.draft.name).not.toBe("");
    }
  });

  it("keeps the equal split for everyone when nobody is named", () => {
    for (const t of ["Chi trả cà phê 60k", "phở 50k", "Tôi chỉ ăn phở 50k"]) {
      const r = run(t);
      expect(r.kind).toBe("ready");
      if (r.kind === "ready") expect(r.draft.split.memberIds).toHaveLength(4);
    }
    const chiPays = run("Chi trả cà phê 60k");
    if (chiPays.kind === "ready") expect(chiPays.draft.payerId).toBe(chi);
  });

  it("#786: an unsure amount in words goes to the AI, a plain meal word asks for the amount", () => {
    expect(parseMateExpense("ăn sáng hai trăm", ctx()).kind).toBe("needs_ai");
    expect(parseMateExpense("ăn sáng", ctx()).kind).toBe("needs_amount");
    // A stray digit with no amount also goes to the AI instead of a question.
    expect(parseMateExpense("ăn sáng 2 người", ctx()).kind).toBe("needs_ai");
  });

  describe("#804 group phrase without a comma", () => {
    const nha = mk("g3", "Nha tro", ["Tôi", "Lan"]);
    const lat = mk("g4", "Da Lat Test", ["Tôi", "Minh"]);
    const two = (current: string) => ctx({ groups: [lat, nha], currentGroupId: current });
    const cases: [string, string, string, string][] = [
      ["g4", "ghi vao nhom nha tro minh tra tien dien 300k", "g3", "tien dien"],
      ["g4", "Nha tro, minh tra tien dien 300k", "g3", "tien dien"],
      ["g3", "minh tra ve xe 60k vao nhom Da Lat", "g4", "ve xe"],
      ["g3", "minh tra ve xe 60k cho nhom Da Lat Test", "g4", "ve xe"],
    ];
    it.each(cases)("from %s: %s", (cur, text, id, name) => {
      const r = parseMateExpense(text, two(cur));
      expect(r.kind).toBe("ready");
      if (r.kind !== "ready") return;
      expect(r.draft.groupId).toBe(id);
      expect(r.draft.groupSwitched).toBe(true);
      expect(r.draft.name.toLowerCase()).toBe(name);
      expect(r.reply).toMatch(/^Đã chuyển sang /);
    });
    it("asks when a shortened name matches several groups", () => {
      const c = ctx({ groups: [lat, mk("g5", "Da Lat 2025", ["Tôi"]), nha], currentGroupId: "g3" });
      expect(parseMateExpense("minh tra ve xe 60k vao nhom Da Lat", c).kind).toBe("ambiguous_group");
    });
    it("never saves to the current group when the named group is unknown", () => {
      const r = parseMateExpense("minh tra ve xe 60k vao nhom Vung Tau", two("g3"));
      expect(r.kind).toBe("unknown_group");
      if (r.kind === "unknown_group") {
        expect(r.mentioned).toBe("Vung Tau");
        expect(r.createLabel).toContain("Vung Tau");
      }
    });
    it("sends the named group and a phrase-free sentence to the AI", () => {
      const r = parseMateExpense("ăn tối với cả nhóm 200k 300k vào nhóm Nha tro", two("g4"));
      expect(r.kind).toBe("needs_ai");
      if (r.kind !== "needs_ai") return;
      expect(r.hints.groupId).toBe("g3");
      expect(r.hints.sentence).not.toMatch(/nhóm\s+nha/i);
      expect(r.hints.sentence).toContain("200k 300k");
    });
    it("still asks for a place in the note without a group word", () => {
      const r = parseMateExpense("vé xe đi Đà Lạt 200k", ctx({ currentGroupId: "g2" }));
      expect(r.kind).toBe("ambiguous_group");
    });
  });
});
