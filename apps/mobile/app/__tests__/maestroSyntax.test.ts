import fs from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "..", "..", ".maestro");
const flows = ["", "subflows"].flatMap((dir) =>
  fs
    .readdirSync(path.join(root, dir))
    .filter((f) => f.endsWith(".yaml"))
    .map((f) => path.join(dir, f)),
);

const topLevel = flows.filter((f) => !f.includes(path.sep));
const read = (flow: string) => fs.readFileSync(path.join(root, flow), "utf8");
const bodyOf = (src: string) => src.split("\n---\n")[1] ?? "";

/**
 * Exceptions are marked in the flow file itself, above `---`, with a reason:
 *   # maestro-syntax: no-launch-fresh <reason>   (the flow starts without launch-fresh and is not link-launched)
 *   # maestro-syntax: no-launch-retry <reason>   (a link-launched flow that cannot retry its launch)
 */
const RULES = ["no-launch-fresh", "no-launch-retry"];
const markerLines = (src: string) => src.split("\n").filter((l) => /^#\s*maestro-syntax:/.test(l));
function hasMarker(src: string, rule: string): boolean {
  return markerLines(src).some((l) => new RegExp(`^#\\s*maestro-syntax:\\s*${rule}\\s+\\S`).test(l));
}
function badMarkers(src: string): string[] {
  return markerLines(src).filter((l) => {
    const m = /^#\s*maestro-syntax:\s*(\S+)\s+\S/.exec(l);
    return !m || !RULES.includes(m[1]);
  });
}

/** A flow that clears state and opens a link with an `e2e_` parameter before any interaction tests the launch itself. */
function linkLaunched(src: string): boolean {
  const body = bodyOf(src);
  if (!/^- clearState\n/.test(body)) return false;
  const link = body.search(/^\s*- openLink: .*[?&]e2e_\w+=/m);
  if (link < 0) return false;
  const first = body.search(/^- (tapOn|assert\w*|inputText)\b/m);
  return first < 0 || link < first;
}

/** Lines that give a step a second command, for example `optional` next to `assertVisible` instead of under it. */
function secondCommands(src: string): string[] {
  const steps = src.slice(src.indexOf("\n---\n") + 5).split("\n");
  return steps.filter((line) => /^ {1,3}[^\s#]/.test(line));
}

describe("maestro flow syntax (#656)", () => {
  // One invalid step stops Maestro before the first flow, so the whole suite gives no result.
  it.each(flows)("%s has one command per step", (flow) => {
    expect(secondCommands(read(flow))).toEqual([]);
  });

  // The form can't save without a group (#526), and these flows start with empty data.
  it.each(flows)("%s creates a group before it saves an expense", (flow) => {
    const src = read(flow);
    const plus = src.indexOf('id: "plus-menu-manual"');
    if (plus < 0 || !src.includes('id: "save-button"')) return;
    expect(src.slice(0, plus)).toMatch(/subflows\/create-group\.yaml|id: "group-save"|[?&]e2e_fx_group=\w+/);
  });

  // The emulator sometimes shows a blank screen after a clear-state launch (#498); the subflow tries again.
  // Flows that test the launch itself start from an `e2e_` link and are recognised by content (see `linkLaunched`).
  it.each(topLevel.filter((f) => !linkLaunched(read(f)) && !hasMarker(read(f), "no-launch-fresh")))(
    "%s starts through launch-fresh (#680)",
    (flow) => {
      const src = read(flow);
      expect(src.split("\n---\n")[1]).toMatch(/^- runFlow: subflows\/launch-fresh\.yaml\n/);
      expect(src).not.toMatch(/launchApp:\s*\n\s*clearState/);
    },
  );

  it.each(topLevel.filter((f) => linkLaunched(read(f)) && !hasMarker(read(f), "no-launch-retry")))(
    "%s retries its link launch (#954)",
    (flow) => {
      const body = bodyOf(read(flow));
      const retry = body.indexOf("- retry:");
      expect(retry).toBeGreaterThanOrEqual(0);
      expect(retry).toBeLessThan(body.indexOf("- openLink:"));
    },
  );

  it.each(topLevel)("%s is checked by a launch rule", (flow) => {
    const src = read(flow);
    const fresh = /^- runFlow: subflows\/launch-fresh\.yaml\n/.test(bodyOf(src));
    expect(fresh || linkLaunched(src) || hasMarker(src, "no-launch-fresh")).toBe(true);
  });

  it.each(flows)("%s has only known, explained markers", (flow) => {
    expect(badMarkers(read(flow))).toEqual([]);
  });

  // The Home buttons are below the calendar on the 320 dp emulator.
  it.each(flows)("%s scrolls to a Home entry button before using it (#680)", (flow) => {
    const src = read(flow);
    const first = src.search(/id: "overview-entry-/);
    if (first < 0) return;
    expect(src.slice(0, first)).toMatch(/scrollUntilVisible:\s*\n\s*element:\s*\n\s*$/);
  });

  it("finds the mistake that stopped the suite", () => {
    expect(secondCommands('appId: a\n---\n- assertVisible: "x"\n  optional: true\n')).toEqual(["  optional: true"]);
    expect(secondCommands('appId: a\n---\n- assertVisible:\n    text: "x"\n    optional: true\n')).toEqual([]);
  });

  it("recognises link-launched flows by content", () => {
    const head = "appId: a\n---\n- clearState\n";
    const retry = (url: string) =>
      `${head}- retry:\n    maxRetries: 2\n    commands:\n      - stopApp\n      - openLink: "${url}"\n`;
    expect(linkLaunched(`${head}- stopApp\n- openLink: "moneymates:///?e2e_fx_group=newvalue"\n`)).toBe(true);
    expect(linkLaunched(retry("moneymates:///?e2e_fx_group=newvalue"))).toBe(true);
    expect(linkLaunched("appId: a\n---\n- runFlow: subflows/launch-fresh.yaml\n")).toBe(false);
    expect(linkLaunched(`${head}- openLink: "moneymates:///settings"\n`)).toBe(false);
    expect(linkLaunched(`${head}- tapOn: "x"\n- openLink: "moneymates:///?e2e_x=1"\n`)).toBe(false);
  });

  it("catches a launchApp with clearState, and a save without a group", () => {
    expect("- launchApp:\n    clearState: true\n").toMatch(/launchApp:\s*\n\s*clearState/);
    const create = /subflows\/create-group\.yaml|id: "group-save"|[?&]e2e_fx_group=\w+/;
    expect('- openLink: "moneymates:///?e2e_fx_group=tokyo"').toMatch(create);
    expect('- tapOn:\n    id: "plus-menu-manual"').not.toMatch(create);
  });

  it("rejects markers with an unknown rule or no reason", () => {
    expect(badMarkers("# maestro-syntax: no-launch-retry because x\n")).toEqual([]);
    expect(badMarkers("# maestro-syntax: no-lunch-retry because x\n")).toHaveLength(1);
    expect(badMarkers("# maestro-syntax: no-launch-retry\n")).toHaveLength(1);
  });
});
