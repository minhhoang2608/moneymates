import fs from "fs";
import path from "path";
import { formatMoney } from "../../src/lib/money/formatMoney";

const dir = path.join(__dirname, "..", "..", ".maestro");
const read = (f: string) => fs.readFileSync(path.join(dir, `${f}.yaml`), "utf8");
const body = (f: string) => read(f).split("\n---\n")[1];

describe("e2e regression maestro flows (#454)", () => {
  it.each(["settlement", "receipt-share", "group-bill", "bill-items"])(
    "%s starts with the launch-fresh subflow",
    (f) => {
      expect(body(f).startsWith("- runFlow: subflows/launch-fresh.yaml\n")).toBe(true);
      expect(read(f)).not.toMatch(/launchApp:\s*\n\s*clearState/);
    },
  );

  it("group-bill waits for the filled form, then changes the split in its sheet before saving", () => {
    const src = read("group-bill");
    const at = ["bill-capture", "bill-photo-card", "check-date", "split-row", "split-mode-amount", "save-button"].map(
      (id) => src.indexOf(`id: "${id}"`),
    );
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(src).toMatch(/extendedWaitUntil:\s*\n\s*visible:\s*\n\s*id: "bill-photo-card"\s*\n\s*timeout: 10000/);
  });

  it("bill-items picks people, uses the split, saves, and reopens the items", () => {
    const src = read("bill-items");
    const at = ["bill-items-button", "bill-item-0-member-2", "bill-item-nobody-1", "bill-items-use", "save-button"].map(
      (id) => src.indexOf(`id: "${id}"`),
    );
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(src.indexOf("bill-items-problem")).toBeGreaterThan(src.indexOf("detail-edit"));
    expect(src).toContain("takeScreenshot: BillItems");
  });

  it("receipt-share waits for e2e-share-receipt after the relaunch", () => {
    const src = read("receipt-share");
    const r = src.indexOf("stopApp: false");
    expect(src.slice(r)).toMatch(
      /extendedWaitUntil:\s*\n\s*visible:\s*\n\s*id: "e2e-share-receipt"\s*\n\s*timeout: 30000/,
    );
  });
});

describe("overview flow (#506)", () => {
  it("scrolls to the empty recent list before asserting it", () => {
    const src = read("overview");
    const scroll = src.search(/scrollUntilVisible:\s*\n\s*element: "Chưa có khoản chi nào"/);
    expect(scroll).toBeGreaterThan(-1);
    expect(scroll).toBeLessThan(src.indexOf('- assertVisible: "Chưa có khoản chi nào"'));
  });

  it("scrolls back up to the total before asserting 20.000đ", () => {
    const src = read("overview");
    const save = src.indexOf('id: "save-button"');
    const up = src.search(/scrollUntilVisible:\s*\n\s*element:\s*\n\s*id: "overview-expense"\s*\n\s*direction: UP/);
    expect(up).toBeGreaterThan(save);
    expect(up).toBeLessThan(src.indexOf('text: "20.000đ"'));
  });
});

describe("launch-fresh subflow (#498)", () => {
  it("retries the clear-state launch until Tổng quan is visible", () => {
    const src = fs.readFileSync(path.join(dir, "subflows", "launch-fresh.yaml"), "utf8");
    const retry = src.search(/- retry:\s*\n\s*maxRetries: \d+\s*\n\s*commands:/);
    expect(retry).toBeGreaterThan(-1);
    const launch = src.search(/launchApp:\s*\n\s*clearState: true/);
    const wait = src.indexOf('id: "screen-overview"');
    expect(launch).toBeGreaterThan(retry);
    expect(wait).toBeGreaterThan(launch);
  });
});

describe("e2e regression maestro flows (#456)", () => {
  it.each(["settings-effects"])("%s starts with the launch-fresh subflow", (f) => {
    expect(body(f).startsWith("- runFlow: subflows/launch-fresh.yaml\n")).toBe(true);
    expect(read(f)).not.toMatch(/launchApp:\s*\n\s*clearState/);
  });
});

describe("e2e regression maestro flows (#474)", () => {
  it.each(["scan-pay"])("%s scrolls to pay-category-more before tapping it", (f) => {
    const src = read(f);
    const scroll = src.search(/scrollUntilVisible:\s*\n\s*element:\s*\n\s*id: "pay-category-more"/);
    expect(scroll).toBeGreaterThan(-1);
    expect(scroll).toBeLessThan(src.indexOf('tapOn:\n    id: "pay-category-more"'));
  });

  it.each(["scan-e2e", "scan-pay"])("%s starts with the launch-fresh subflow", (f) => {
    expect(body(f).startsWith("- runFlow: subflows/launch-fresh.yaml\n")).toBe(true);
    expect(read(f)).not.toMatch(/launchApp:\s*\n\s*clearState/);
  });

  it.each(["scan-pay"])("%s waits for screen-pay-confirm before pay-category-more", (f) => {
    const src = read(f);
    expect(src.indexOf('id: "screen-pay-confirm"')).toBeGreaterThan(src.indexOf('id: "scan-e2e-feed"'));
    expect(src.indexOf('id: "screen-pay-confirm"')).toBeLessThan(src.indexOf('id: "pay-category-more"'));
  });
});

describe("e2e regression maestro flows (#611)", () => {
  it("no flow asserts the removed Tổng quan label", () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (p.endsWith(".yaml")) files.push(p);
      }
    };
    walk(dir);
    for (const f of files) {
      expect(fs.readFileSync(f, "utf8")).not.toContain("Tổng quan");
    }
  });

  it("target-line scrolls to the group card before the first Đà Lạt check", () => {
    const src = read("target-line");
    const scroll = src.indexOf('id: "group-card"');
    expect(scroll).toBeGreaterThan(-1);
    expect(scroll).toBeLessThan(src.indexOf('id: "group-card-name"'));
  });

  it("settlement waits for qr-popup-code after tapping QR", () => {
    const src = read("settlement");
    const tap = src.indexOf('text: "QR"');
    const wait = src.indexOf("extendedWaitUntil", tap);
    expect(wait).toBeGreaterThan(tap);
    expect(src.indexOf('id: "qr-popup-code"', wait)).toBeGreaterThan(wait);
  });
});

describe("e2e regression maestro flows (#618)", () => {
  it("target-line starts with launch-fresh and has no bare clearState launch", () => {
    expect(body("target-line").startsWith("- runFlow: subflows/launch-fresh.yaml\n")).toBe(true);
    expect(read("target-line")).not.toMatch(/launchApp:\s*\n\s*clearState/);
  });

  it("target-line opens the group via its card id", () => {
    expect(read("target-line")).toContain('id: "group-card-.*"');
  });

  it("settlement taps the QR button by id, checks no-account, and marks paid by id", () => {
    const src = read("settlement");
    const tap = src.indexOf('id: "qr-[0-9a-f-]+"');
    expect(tap).toBeGreaterThan(-1);
    expect(src.indexOf('id: "qr-no-account"')).toBeGreaterThan(tap);
    expect(src.indexOf('id: "qr-no-account"')).toBeLessThan(src.indexOf('id: "qr-popup-code"', tap + 1) + 400);
    expect(src).toContain('id: "mark-paid-.*"');
  });
});

describe("history-stats-unconverted (#991)", () => {
  it("scrolls to overview-stats-link before every tap on it", () => {
    const src = read("history-stats-unconverted");
    const taps = src.split('- tapOn:\n    id: "overview-stats-link"').length - 1;
    expect(taps).toBe(2);
    const scrolls = src.match(
      /scrollUntilVisible:\s*\n\s*element:\s*\n\s*id: "overview-stats-link"[\s\S]*?- tapOn:\s*\n\s*id: "overview-stats-link"/g,
    );
    expect(scrolls).toHaveLength(2);
  });
});

describe("small emulator (#680)", () => {
  it.each([
    ["group-bill", "payer-picker"],
    ["backup-restore", "backup-password-confirm"],
    ["backup-restore", "restore-pick"],
    ["backup-restore", "restore-unlock"],
    ["add-expense-sheet", "split-row"],
    ["group-expense", "split-summary"],
    ["group-expense", "group-recap"],
    ["stats", "overview-stats-link"],
    ["history-stats-unconverted", "overview-stats-link"],
  ])("%s scrolls to %s before using it", (f, id) => {
    const src = read(f);
    expect(src.slice(0, src.indexOf(`id: "${id}"`))).toMatch(/scrollUntilVisible:\s*\n\s*element:\s*\n\s*$/);
  });

  // `scrollUntilVisible` is no help here: a row behind the footer or the Mate button counts as visible.
  it.each([
    ["settlement", "group-summary", "qr-[0-9a-f-]+"],
    ["group-summary", "group-summary", "mark-paid-.*"],
    ["expense-edit-paid", "group-summary", "mark-paid-.*"],
    ["share-summary", "summary-send", "share-summary-with-qr"],
  ])("%s: after %s it goes to the end of the page before it taps %s", (f, open, id) => {
    const src = read(f);
    const start = src.indexOf(`- tapOn:\n    id: "${open}"`);
    const tap = src.indexOf(`- tapOn:\n    id: "${id}"`);
    expect(start).toBeGreaterThan(-1);
    expect(tap).toBeGreaterThan(start);
    expect(src.slice(start, tap)).toMatch(/\n- scroll\n/);
  });

  it("home-day-popup moves the calendar clear of the + button before it taps the day", () => {
    const src = read("home-day-popup");
    expect(src).toMatch(
      /- swipe:\n {4}start: "50%,70%"\n {4}end: "50%,40%"\n {4}duration: \d+\n- tapOn:\n {4}text: "Ngày /,
    );
  });

  it("group-summary records An's payment in the sheet and keeps Bình's row", () => {
    const src = read("group-summary");
    const at = ['id: "mark-paid-.*"', 'id: "partial-pay-save"', 'id: "undo-paid-.*"', 'text: "300.000đ"'].map((x) =>
      src.indexOf(x),
    );
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((x, y) => x - y));
  });

  it("payment-apps toggles VNPay from the search result, without scrolling (#746)", () => {
    const src = read("payment-apps");
    const input = src.indexOf('inputText: "vnp"');
    const tap = src.indexOf('id: "payment-app-switch-vnpay"');
    expect(input).toBeGreaterThan(-1);
    expect(src.indexOf("hideKeyboard", input)).toBeLessThan(tap);
    expect(tap).toBeLessThan(src.indexOf("eraseText"));
    expect(src).not.toContain("centerElement");
    expect(src).not.toContain("scrollUntilVisible");
  });

  it.each(["mate-query", "mate-refuse", "mate-add-expense"])("%s closes the keyboard after every message", (f) => {
    const lines = read(f).split("\n");
    const inputs = lines.flatMap((l, i) => (l.startsWith("- inputText:") ? [i] : []));
    expect(inputs.length).toBeGreaterThan(0);
    for (const i of inputs) expect(lines[i + 1]).toBe("- pressKey: Enter");
  });

  it("bill-items shows all months in Lịch sử, because the fixture bill has a fixed date", () => {
    const src = read("bill-items");
    expect(src.indexOf('id: "history-pick-all"')).toBeGreaterThan(src.indexOf('id: "bottom-tab-history"'));
    expect(src.indexOf('id: "history-pick-all"')).toBeLessThan(src.indexOf('id: "history-open-.*"'));
  });
});

describe("backup-restore on the small emulator (#755, #767)", () => {
  const src = read("backup-restore");

  it("closes the keyboard between the two password inputs", () => {
    const first = src.indexOf('inputText: "matkhau123"');
    const confirm = src.indexOf('id: "backup-password-confirm"');
    expect(src.slice(first, confirm)).toContain("hideKeyboard");
  });

  it("creates the backup with the keyboard's Enter key (#846)", () => {
    const confirm = src.indexOf('id: "backup-password-confirm"');
    const key = src.indexOf("pressKey: Enter", confirm);
    expect(key).toBeGreaterThan(confirm);
    expect(key).toBeLessThan(src.indexOf('visible: "File sao lưu đã sẵn sàng"'));
  });

  it.each(["File sao lưu đã sẵn sàng", "Khôi phục từ file này?", "Đã khôi phục dữ liệu"])(
    "waits long for %s",
    (text) => {
      const m = src.match(
        new RegExp(`extendedWaitUntil:\\n {4}visible: "${text.replace("?", "\\?")}"\\n {4}timeout: (\\d+)`),
      );
      expect(m).not.toBeNull();
      expect(Number(m![1])).toBeGreaterThanOrEqual(30000);
    },
  );

  it("saves from the ready sheet and closes it before restoring (#845)", () => {
    const ready = src.indexOf('visible: "File sao lưu đã sẵn sàng"');
    const save = src.indexOf('id: "backup-ready-save"');
    const saved = src.indexOf('visible: "Đã lưu file sao lưu"');
    const close = src.indexOf('id: "backup-ready-close"');
    expect(ready).toBeGreaterThan(-1);
    expect(save).toBeGreaterThan(ready);
    expect(saved).toBeGreaterThan(save);
    expect(close).toBeGreaterThan(saved);
    expect(close).toBeLessThan(src.indexOf('id: "backup-last"'));
  });

  it("scrolls up to backup-last before asserting Lần gần nhất (#767)", () => {
    const toast = src.indexOf('visible: "File sao lưu đã sẵn sàng"');
    const scroll = src.indexOf('id: "backup-last"\n    direction: UP');
    const assertion = src.indexOf('- assertVisible:\n    id: "backup-last"\n    text: ".*Lần gần nhất.*"');
    expect(toast).toBeGreaterThan(-1);
    expect(scroll).toBeGreaterThan(toast);
    expect(assertion).toBeGreaterThan(scroll);
  });
});

describe("group-filters on the small emulator (#768)", () => {
  const src = read("group-filters");
  const hint = src.indexOf('id: "group-hint"');
  it("checks both rows before scrolling to group-hint", () => {
    expect(src.indexOf('element: "Di chuyển"')).toBeGreaterThan(-1);
    expect(src.indexOf('element: "Di chuyển"')).toBeLessThan(hint);
    expect(src.indexOf('element: "Ăn uống"')).toBeLessThan(hint);
  });
  it("scrolls UP before looking for any row after reaching group-hint", () => {
    const after = src.slice(hint);
    const next = after.indexOf("scrollUntilVisible:");
    expect(after.slice(next, next + 120)).toContain("direction: UP");
  });
  it("taps group-search again before eraseText", () => {
    const erase = src.indexOf("eraseText");
    const before = src.slice(0, erase);
    expect(before.lastIndexOf('id: "group-search"\n    direction: UP')).toBeGreaterThan(
      before.lastIndexOf("pressKey: Enter"),
    );
    expect(before.trimEnd()).toMatch(/id: "group-search"\n-$/);
  });
  it("still types a search and taps one payer chip", () => {
    expect(src).toContain('inputText: "di chuyển"');
    expect(src).toContain("eraseText");
    expect(src).toContain('tapOn: ".*An đã chi.*"');
    expect(src).toContain('id: "group-chip-all"');
  });
});

describe("group-filters chip by name (#822)", () => {
  const src = read("group-filters");
  it("does not tap a payer chip by index", () => {
    expect(src).not.toMatch(/group-chip-\.\*/);
  });
  it("taps the An chip by its label and does not assert selected on the chip", () => {
    expect(src).toContain('tapOn: ".*An đã chi.*"');
    expect(src.slice(src.indexOf('tapOn: ".*An đã chi.*"'))).not.toMatch(/selected: true/);
  });
  it("asserts the list is not empty after the search and the chip", () => {
    const enter = src.indexOf("pressKey: Enter");
    expect(src.slice(enter, enter + 160)).toContain('id: "group-expenses-empty"');
    const tap = src.indexOf('tapOn: ".*An đã chi.*"');
    expect(src.slice(tap, tap + 260)).toContain('assertNotVisible:\n    id: "group-expenses-empty"');
  });
  it("accepts a row that is only half visible", () => {
    const blocks = src.match(/scrollUntilVisible:\n\s+element: "[^"]+"[^-]*/g) ?? [];
    expect(blocks.length).toBeGreaterThan(3);
    for (const b of blocks) expect(b).toContain("visibilityPercentage: 50");
  });
});

describe("onboarding flow hardening (#794)", () => {
  const src = read("onboarding");
  it("retries the cold-start link and waits 60 s for onboarding-profile", () => {
    const retry = src.indexOf("- retry:");
    const open = src.indexOf('openLink: "moneymates:///onboarding?e2e_onboarding=1"');
    const wait = src.indexOf('id: "onboarding-profile"');
    expect(src.indexOf("- clearState")).toBeLessThan(retry);
    expect(retry).toBeGreaterThan(-1);
    expect(open).toBeGreaterThan(retry);
    expect(wait).toBeGreaterThan(open);
    expect(src.slice(wait, wait + 60)).toContain("timeout: 60000");
  });
  it("centres row-onboarding before tapping it", () => {
    const scroll = src.indexOf('id: "row-onboarding"');
    const tap = src.indexOf('id: "row-onboarding"', scroll + 1);
    expect(src.slice(scroll, tap)).toContain("centerElement: true");
    expect(tap).toBeGreaterThan(scroll);
  });
});

describe("group-filters search keyboard (#790)", () => {
  const src = read("group-filters");
  const type = src.indexOf('inputText: "di chuyển"');
  const erase = src.indexOf("eraseText");
  it("never sends hideKeyboard (Back) on the group page", () => {
    expect(src).not.toMatch(/^- hideKeyboard/m);
  });
  it("asserts the typed search text right after inputText", () => {
    const after = src.slice(type, type + 120);
    expect(after).toContain('id: "group-search"');
    expect(after).toContain('text: "di chuyển"');
  });
  it("dismisses the keyboard with Enter after typing and after erasing", () => {
    const e1 = src.indexOf("pressKey: Enter", type);
    expect(e1).toBeGreaterThan(type);
    expect(e1).toBeLessThan(src.indexOf("scrollUntilVisible", type));
    const e2 = src.indexOf("pressKey: Enter", erase);
    expect(e2).toBeGreaterThan(erase);
    expect(e2).toBeLessThan(src.indexOf("scrollUntilVisible", erase));
  });
  it("stays on the group page after each Enter", () => {
    for (const from of [type, erase]) {
      const enter = src.indexOf("pressKey: Enter", from);
      expect(src.slice(enter, enter + 90)).toContain('id: "screen-group-detail"');
    }
  });
});

describe("group-discard flow (#792)", () => {
  const src = read("group-discard");
  it("starts fresh, closes the keyboard with Enter (no hideKeyboard)", () => {
    expect(src).toContain("runFlow: subflows/launch-fresh.yaml");
    expect(src).not.toContain("hideKeyboard");
    expect(src.indexOf("pressKey: Enter")).toBeGreaterThan(src.indexOf('inputText: "Đà Lạt"'));
    expect(src.indexOf("pressKey: Enter")).toBeLessThan(src.indexOf('id: "group-close"'));
  });
  it("waits for the popup to be gone before asserting the name", () => {
    const gone = src.indexOf('notVisible: "Bỏ thay đổi?"');
    expect(gone).toBeGreaterThan(src.indexOf('id: "discard-popup-cancel"'));
    expect(gone).toBeLessThan(src.lastIndexOf('text: "Đà Lạt"'));
  });
  it("asserts the name is visible after Enter and again after the popup (#821)", () => {
    const enter = src.indexOf("pressKey: Enter");
    const first = src.indexOf('text: "Đà Lạt"');
    expect(first).toBeGreaterThan(enter);
    expect(first).toBeLessThan(src.indexOf('id: "group-close"'));
    expect(src.lastIndexOf('text: "Đà Lạt"')).toBeGreaterThan(first);
  });
  it("waits for the groups screen after Bỏ", () => {
    const after = src.slice(src.indexOf('id: "discard-popup-confirm"'));
    expect(after).toContain("extendedWaitUntil");
    expect(after).toContain('id: "screen-groups"');
  });
});

describe("e2e four flows (#915)", () => {
  it("group-filters picks the payer by button id + name, not by index", () => {
    const src = read("group-filters");
    expect(src).not.toMatch(/id: "payer-\.\*"\s*\n\s*index:/);
    expect(src).toMatch(/tapOn:\s*\n\s*id: "payer-\.\*"\s*\n\s*text: "An"/);
    expect(src).toMatch(/assertVisible:\s*\n\s*id: "payer-\.\*"\s*\n\s*text: "An"\s*\n\s*selected: true/);
  });
});

describe("e2e group-filters (#929)", () => {
  it("does not use childOf payer-picker (it never matched the accessible member button)", () => {
    expect(read("group-filters")).not.toMatch(/childOf/);
  });

  it.each(["group-members-keyboard", "keyboard-visible"])("%s does not use hideKeyboard", (f) => {
    expect(body(f)).not.toContain("hideKeyboard");
  });
});

describe("currency-edit-delete (#941)", () => {
  const flows = fs
    .readdirSync(dir, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith(".yaml"));

  it("only uses bottom tabs that exist", () => {
    for (const f of flows) {
      const ids = [...fs.readFileSync(path.join(dir, f), "utf8").matchAll(/bottom-tab-([a-z]+)/g)].map((m) => m[1]);
      for (const id of ids) expect(["home", "history", "groups", "profile"]).toContain(id);
    }
  });

  it.each(["currency-edit-delete", "currency-add"])("%s reaches Cài đặt through Hồ sơ", (f) => {
    const src = body(f);
    const at = ["bottom-tab-profile", "row-settings", "settings-currency"].map((id) => src.indexOf(`id: "${id}"`));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(src).toMatch(/scrollUntilVisible:\s*\n\s*element:\s*\n\s*id: "settings-currency"/);
  });

  it("edits then deletes LAK and asserts the currency value by id", () => {
    const src = body("currency-edit-delete");
    const at = [
      "currency-edit-save",
      "currency-edit-delete",
      "currency-delete-confirm-confirm",
      "settings-currency-value",
    ].map((id) => src.indexOf(`id: "${id}"`));
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(src).toMatch(/currency-delete-confirm-confirm"\s*\n- waitForAnimationToEnd/);
    expect(src).not.toMatch(/- assertVisible: "VND"/);
  });
});

describe("FX seed with expenses (#956)", () => {
  it.each(["group-fx-summary-norate", "group-fx-summary"])(
    "%s opens the group by its card id, not by the name the Cần trả caption also shows",
    (f) => {
      const src = body(f);
      expect(src).not.toMatch(/text: "New York"/);
      const at = ['id: "group-card-[0-9a-f-]+"', 'id: "group-summary"', 'id: "screen-group-summary"'].map((s) =>
        src.indexOf(s),
      );
      expect(at).not.toContain(-1);
      expect(at).toEqual([...at].sort((a, b) => a - b));
    },
  );
});

describe("groups-unconverted pad value (#955)", () => {
  it("asserts the amount pad with the formatted USD amount", () => {
    const expected = formatMoney(18000, { code: "USD", minorDigits: 2 });
    expect(expected).toBe("180,00 USD");
    expect(body("groups-unconverted")).toContain(`text: "${expected}"`);
  });
});

describe("home-unconverted pad value (#990)", () => {
  it("asserts the amount pad with the formatted USD amount", () => {
    const expected = formatMoney(18000, { code: "USD", minorDigits: 2 });
    expect(expected).toBe("180,00 USD");
    expect(body("home-unconverted")).toContain(`text: "${expected}"`);
  });

  it("no flow asserts a USD amount without two decimals", () => {
    const bad = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".yaml"))
      .filter((f) => /"\d+ USD"/.test(fs.readFileSync(path.join(dir, f), "utf8")));
    expect(bad).toEqual([]);
  });
});

describe("group-fx-summary asserts what the real seed renders (#957)", () => {
  it("every assertVisible text is checked by fxSeedSummary.test.tsx", () => {
    const flow = body("group-fx-summary");
    const unit = fs.readFileSync(path.join(__dirname, "fxSeedSummary.test.tsx"), "utf8");
    const texts = [...flow.matchAll(/^- (?:assertVisible:|scrollUntilVisible:\n {4}element:) "(.+)"$/gm)].map(
      (m) => m[1],
    );
    expect(texts).toHaveLength(5);
    for (const t of texts) expect(unit).toContain(`"${t}"`);
  });
});

describe("FX summary flows (#1003)", () => {
  it.each(["group-fx-summary", "group-fx-summary-norate", "group-fx-pay"])(
    "%s taps the card once and waits for the loaded hero before tapping group-summary",
    (f) => {
      const src = body(f);
      expect(src).not.toMatch(/text: "New York"/);
      expect(src).toMatch(/id: "group-card-\[0-9a-f-\]\+"\n {4}retryTapIfNoChange: false/);
      const wait = src.indexOf('visible:\n      id: "group-summary"');
      const tap = src.indexOf('- tapOn:\n    id: "group-summary"');
      expect(wait).toBeGreaterThan(-1);
      expect(tap).toBeGreaterThan(wait);
    },
  );
});

describe("home-unconverted row (#1026)", () => {
  const usd = { code: "USD", minorDigits: 2 };
  it("asserts my share (180 USD over Tôi, An, Bình), not the whole amount", () => {
    const seed = fs.readFileSync(path.join(__dirname, "..", "..", "src", "e2e", "fxSeed.ts"), "utf8");
    expect(seed).toContain('members: ["An", "Bình"]');
    const expected = `Chưa quy đổi: ${formatMoney(18000 / 3, usd)}`;
    expect(expected).toBe("Chưa quy đổi: 60,00 USD");
    expect(body("home-unconverted")).toContain(`text: "${expected}"`);
    expect(body("home-unconverted")).not.toContain("120,00 USD");
  });

  it("scrolls to the row before tapping it", () => {
    const src = body("home-unconverted");
    expect(src).toMatch(
      /scrollUntilVisible:\s*\n\s*element:\s*\n\s*text: "Chưa quy đổi: 60,00 USD"\s*\n\s*direction: DOWN/,
    );
    expect(src.indexOf("scrollUntilVisible")).toBeLessThan(src.indexOf('id: "home-unconverted-row"'));
  });

  it("the row disappears from Home after the rate is saved", () => {
    const src = body("home-unconverted");
    expect(src.indexOf('id: "group-save"')).toBeLessThan(src.lastIndexOf("assertNotVisible"));
    expect(src).toMatch(/assertNotVisible:\s*\n\s*id: "home-unconverted-row"/);
  });
});

describe("off-screen targets are scrolled to before they are asserted (#1016)", () => {
  const scrolled = (f: string, target: string) =>
    new RegExp(`- scrollUntilVisible:\\n {4}element:(?: "${target}"|\\n {6}id: "${target}")\\n`).test(body(f));

  it.each([
    ["group-fx-summary", "Bình trả Tôi 923.000đ"],
    ["group-fx-summary-norate", "Bình trả Tôi 35,50 USD"],
    ["group-fx-summary-norate", "group-rate-input"],
    ["group-fx-pay", "Bình trả Tôi 923.000đ"],
    ["group-rate", "group-rate-input"],
    ["groups-unconverted", "group-rate-input"],
    ["scan-from-group", "target-line"],
    ["group-currency-voice-mate", "voice-currency-question"],
  ])("%s scrolls to %s", (f, target) => {
    expect(scrolled(f, target)).toBe(true);
  });

  it("history-stats-unconverted centres the stats link so the Mate bubble does not take the tap", () => {
    expect(body("history-stats-unconverted").match(/centerElement: true/g)).toHaveLength(2);
  });

  it("keyboard-visible blurs the empty member field with Enter before it scrolls to group-save", () => {
    const src = body("keyboard-visible");
    const hide = src.lastIndexOf("- pressKey: Enter");
    expect(hide).toBeGreaterThan(src.indexOf('id: "member-name-1"'));
    expect(hide).toBeLessThan(src.indexOf('element:\n      id: "group-save"'));
  });
});
