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
    expect(src.slice(0, plus)).toMatch(/subflows\/create-group\.yaml|id: "group-save"/);
  });

  it("finds the mistake that stopped the suite", () => {
    expect(secondCommands('appId: a\n---\n- assertVisible: "x"\n  optional: true\n')).toEqual(["  optional: true"]);
    expect(secondCommands('appId: a\n---\n- assertVisible:\n    text: "x"\n    optional: true\n')).toEqual([]);
  });
});
