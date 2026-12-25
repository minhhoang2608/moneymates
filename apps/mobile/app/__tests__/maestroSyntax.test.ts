import fs from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "..", "..", ".maestro");
const flows = ["", "subflows"].flatMap((dir) =>
  fs
    .readdirSync(path.join(root, dir))
    .filter((f) => f.endsWith(".yaml"))
    .map((f) => path.join(dir, f)),
);

/** Lines that give a step a second command, for example `optional` next to `assertVisible` instead of under it. */
function secondCommands(src: string): string[] {
  const steps = src.slice(src.indexOf("\n---\n") + 5).split("\n");
  return steps.filter((line) => /^ {1,3}[^\s#]/.test(line));
}

describe("maestro flow syntax (#656)", () => {
  // One invalid step stops Maestro before the first flow, so the whole suite gives no result.
  it.each(flows)("%s has one command per step", (flow) => {
    expect(secondCommands(fs.readFileSync(path.join(root, flow), "utf8"))).toEqual([]);
  });

  // The form can't save without a group (#526), and these flows start with empty data.
  it.each(flows)("%s creates a group before it saves an expense", (flow) => {
    const src = fs.readFileSync(path.join(root, flow), "utf8");
    const plus = src.indexOf('id: "plus-menu-manual"');
    if (plus < 0 || !src.includes('id: "save-button"')) return;
    expect(src.slice(0, plus)).toMatch(
      /subflows\/create-group\.yaml|id: "group-save"|e2e_fx_group=(1|rate|summary|pay)/,
    );
  });

  // The emulator sometimes shows a blank screen after a clear-state launch (#498); the subflow tries again.
  // `onboarding`, `perf-seed` and `group-currency-usd` and `group-currency-usd-rate` and `group-fx-summary` and `group-fx-summary-norate` test the launch itself and start from a link.
  it.each(
    flows.filter(
      (f) =>
        !f.includes(path.sep) &&
        ![
          "onboarding.yaml",
          "perf-seed.yaml",
          "group-currency-usd.yaml",
          "group-currency-usd-rate.yaml",
          "group-fx-summary.yaml",
          "group-fx-summary-norate.yaml",
          "groups-unconverted.yaml",
          "history-stats-unconverted.yaml",
          "group-bill-usd.yaml",
          "home-unconverted.yaml",
          "scan-pay-usd.yaml",
          "receipt-share-usd.yaml",
          "group-fx-pay.yaml",
          "share-summary-fx.yaml",
          "scan-from-group.yaml",
          "group-currency-voice-mate.yaml",
          "group-currency-mate.yaml",
        ].includes(f),
    ),
  )("%s starts through launch-fresh (#680)", (flow) => {
    const src = fs.readFileSync(path.join(root, flow), "utf8");
    expect(src.split("\n---\n")[1]).toMatch(/^- runFlow: subflows\/launch-fresh\.yaml\n/);
    expect(src).not.toMatch(/launchApp:\s*\n\s*clearState/);
  });

  it.each(["home-unconverted.yaml", "onboarding.yaml", "group-bill-usd.yaml"])(
    "%s retries its link launch (#954)",
    (flow) => {
      const src = fs.readFileSync(path.join(root, flow), "utf8");
      const body = src.split("\n---\n")[1];
      const retry = body.indexOf("- retry:");
      expect(retry).toBeGreaterThanOrEqual(0);
      expect(retry).toBeLessThan(body.indexOf("- openLink:"));
    },
  );

  // The Home buttons are below the calendar on the 320 dp emulator.
  it.each(flows)("%s scrolls to a Home entry button before using it (#680)", (flow) => {
    const src = fs.readFileSync(path.join(root, flow), "utf8");
    const first = src.search(/id: "overview-entry-/);
    if (first < 0) return;
    expect(src.slice(0, first)).toMatch(/scrollUntilVisible:\s*\n\s*element:\s*\n\s*$/);
  });

  it("finds the mistake that stopped the suite", () => {
    expect(secondCommands('appId: a\n---\n- assertVisible: "x"\n  optional: true\n')).toEqual(["  optional: true"]);
    expect(secondCommands('appId: a\n---\n- assertVisible:\n    text: "x"\n    optional: true\n')).toEqual([]);
  });
});
