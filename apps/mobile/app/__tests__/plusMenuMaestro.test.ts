import fs from "fs";
import path from "path";

const root = path.join(__dirname, "..", "..");
const flow = fs.readFileSync(path.join(root, ".maestro", "plus-menu.yaml"), "utf8");
const step = (id: string) => flow.slice(flow.indexOf(`id: "${id}"`));

describe("plus-menu maestro flow (#769)", () => {
  it("confirms the discard popup after Back from Voice, before waiting for the bar", () => {
    const afterVoice = step("plus-menu-voice");
    const back = afterVoice.indexOf("- back");
    const ask = afterVoice.indexOf('assertVisible: "Bỏ thay đổi?"');
    const confirm = afterVoice.indexOf('id: "discard-popup-confirm"');
    const wait = afterVoice.indexOf('id: "bottom-bar-plus"\n    timeout');
    expect(back).toBeGreaterThan(0);
    expect(ask).toBeGreaterThan(back);
    expect(confirm).toBeGreaterThan(ask);
    expect(wait).toBeGreaterThan(confirm);
  });

  it("has no discard step for the clean Nhập tay and Chụp bill drafts", () => {
    expect(flow.match(/discard-popup-confirm/g)).toHaveLength(1);
  });

  it("uses test IDs that still exist in the app", () => {
    const guard = fs.readFileSync(path.join(root, "src/hooks/useDiscardGuard.tsx"), "utf8");
    const popup = fs.readFileSync(path.join(root, "src/components/ConfirmPopup.tsx"), "utf8");
    expect(guard).toContain('testID="discard-popup"');
    expect(popup).toContain("`${testID}-confirm`");
  });
});
