import fs from "fs";
import path from "path";

const FLOWS = [
  "groups",
  "target-line",
  "settlement",
  "group-summary",
  "group-expense",
  "settings",
  "settings-effects",
  "categories",
  "group-members-keyboard",
];
const TARGETS = [
  "group-edit-title",
  "category-sheet-title",
  "amount-preview",
  "account-no-label",
  "settings-general-heading",
];
const dir = path.join(__dirname, "..", "..", ".maestro");
const read = (f: string) => fs.readFileSync(path.join(dir, `${f}.yaml`), "utf8");

describe("maestro keyboard dismissal", () => {
  it.each(FLOWS)("%s has no bare hideKeyboard", (f) => {
    expect(read(f)).not.toMatch(/^\s*-\s*hideKeyboard\s*$/m);
  });

  it("only uses allow-listed dismiss targets", () => {
    const ids = new Set<string>();
    for (const f of FLOWS) {
      for (const m of read(f).matchAll(/id: "([^"]+)"\n- waitForAnimationToEnd/g)) ids.add(m[1]);
    }
    expect(ids.size).toBeGreaterThan(0);
    for (const id of ids) expect(TARGETS).toContain(id);
  });

  it.each(["groups", "target-line", "settlement", "group-summary", "group-expense"])(
    "%s dismisses the group form keyboard with Enter",
    (f) => {
      const src = read(f);
      expect(src).not.toContain('id: "group-edit-title"');
      expect(src).not.toContain('id: "member-add"\n');
      const lines = src.split("\n");
      const start = lines.findIndex((l) => l.includes("Đà Lạt"));
      const end = lines.findIndex((l) => l.includes('id: "screen-group-edit"'));
      const inputs = lines
        .map((l, i) => (i >= start && i < end && /^- inputText:/.test(l) ? i : -1))
        .filter((i) => i >= 0);
      expect(inputs.length).toBe(1);
      for (const i of inputs) {
        expect(lines[i + 1]).toBe("- pressKey: Enter");
        expect(lines[i + 2]).toBe("- waitForAnimationToEnd");
      }
      // Members go through the add-member subflow, which scrolls the field clear of the footer (#860).
      const members = lines.slice(start, end).filter((l) => l.includes("subflows/add-member.yaml"));
      expect(members.length).toBe(2);
    },
  );

  it("group-members-keyboard keeps its keyboard assertions and dismisses via the title", () => {
    const src = read("group-members-keyboard");
    expect(src).not.toContain("pressKey: Back");
    expect(src.match(/- pressKey: Enter/g)).toHaveLength(3);
    const dismiss = src.indexOf('id: "group-edit-title"');
    expect(dismiss).toBeGreaterThan(0);
    for (const id of ["member-add-input", "member-add", "member-name-3"]) {
      const at = src.indexOf(`- assertVisible:\n    id: "${id}"`);
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThan(dismiss);
    }
  });

  it("keyboard-visible waits for the Mate modal to close and keeps its group-save check", () => {
    const src = read("keyboard-visible");
    expect(src).toMatch(
      /id: "mate-close"\n(#.*\n)?- waitForAnimationToEnd\n- extendedWaitUntil:\n    notVisible:\n      id: "mate-popup"\n    timeout: 5000\n/,
    );
    expect(src).toMatch(
      /- pressKey: Enter\n- takeScreenshot: KeyboardGroupAfterEnter\n- waitForAnimationToEnd\n(#.*\n)?- extendedWaitUntil:\n    visible:\n      id: "group-save"/,
    );
  });

  it("keyboard-visible waits for the group form and checks the typed name before Enter", () => {
    const src = read("keyboard-visible");
    expect(src).toMatch(
      /id: "screen-group-edit"\n    timeout: 5000\n- tapOn:\n    id: "group-name"\n- inputText: "Đà Lạt"\n(#.*\n)?- assertVisible:\n    id: "group-name"\n    text: "Đà Lạt"\n- pressKey: Enter/,
    );
    expect(src).not.toMatch(/hideKeyboard|pressKey: Back/);
  });

  it("the add-member subflow dismisses the keyboard with Enter", () => {
    const src = fs.readFileSync(path.join(dir, "subflows", "add-member.yaml"), "utf8");
    expect(src).toContain("centerElement: true");
    expect(src).toMatch(/- inputText: \$\{NAME\}\n- pressKey: Enter\n- waitForAnimationToEnd/);
  });

  it("screens render the dismiss targets", () => {
    const app = path.join(__dirname, "..");
    expect(fs.readFileSync(path.join(app, "group", "edit.tsx"), "utf8")).toContain('testID="group-edit-title"');
    expect(fs.readFileSync(path.join(app, "group", "edit.tsx"), "utf8")).toContain("onPress={Keyboard.dismiss}");
    expect(
      fs.readFileSync(path.join(app, "..", "src", "components", "category", "CategoryEditSheet.tsx"), "utf8"),
    ).toContain('testID="category-sheet-title"');
    expect(fs.readFileSync(path.join(app, "bank-accounts.tsx"), "utf8")).toContain('testID="account-no-label"');
    expect(fs.readFileSync(path.join(app, "settings.tsx"), "utf8")).toContain('testID="settings-general-heading"');
  });
});

// In three E2E runs "Tiếp tục" was never found after `inputText` on the amount, but it was after taps on the pad's keys.
// Key events most likely open the emulator's keyboard over the bottom of the sheet, and Maestro skips covered views.
describe("the amount pad is used with its own keys (#679)", () => {
  const flows = fs.readdirSync(dir).flatMap((f) => (f.endsWith(".yaml") ? [f.replace(/\.yaml$/, "")] : []));
  const padSteps = (src: string) =>
    [...src.matchAll(/id: "amount-input"\n([\s\S]*?)id: "amount-continue"/g)].map((m) => m[1]);

  it.each(flows.filter((f) => padSteps(read(f)).length > 0))("%s", (f) => {
    for (const steps of padSteps(read(f))) {
      expect(steps).toMatch(/id: "pad-key-/);
      expect(steps).not.toMatch(/inputText|eraseText/);
    }
  });

  it("covers the flows that add an expense", () => {
    expect(flows.filter((f) => padSteps(read(f)).length > 0).length).toBeGreaterThan(15);
  });

  it("group-rate checks the typed rate before Enter and waits for group-save after it (#932)", () => {
    const src = read("group-rate");
    expect(src).toMatch(
      /- inputText: "26000"\n- assertVisible:\n    id: "group-rate-input"\n    text: "26000"\n(#.*\n)?- pressKey: Enter\n- waitForAnimationToEnd\n- extendedWaitUntil:\n    visible:\n      id: "group-save"/,
    );
    expect(src).toMatch(/id: "screen-group-detail"\n- tapOn:\n    id: "group-edit"/);
  });

  it("group-rate waits for the closing form to be gone before reopening it (#949)", () => {
    const src = read("group-rate");
    expect(src).toMatch(
      /id: "group-save"\n(?:- extendedWaitUntil:\n    visible:\n      id: "screen-group-detail"\n    timeout: 5000\n)?(#.*\n)*- extendedWaitUntil:\n    notVisible:\n      id: "screen-group-edit"[\s\S]*?- waitForAnimationToEnd\n[\s\S]*?- tapOn:\n    id: "group-edit"\n- extendedWaitUntil:\n    visible:\n      id: "group-rate-input"[\s\S]*?text: "26\\\\.000"\n$/,
    );
  });
});
