import { PAY_APPS } from "../apps";
import { detectInstalledApps } from "../installedApps";

describe("detectInstalledApps", () => {
  it("returns apps whose scheme can be opened", async () => {
    const ids = await detectInstalledApps(PAY_APPS, async (url) => url === "momo://");
    expect(ids).toEqual(["momo"]);
  });
  it("treats a throwing probe as not installed", async () => {
    const ids = await detectInstalledApps(PAY_APPS, async () => {
      throw new Error("boom");
    });
    expect(ids).toEqual([]);
  });
  it("skips apps without a scheme", async () => {
    const probe = jest.fn(async () => true);
    const ids = await detectInstalledApps(PAY_APPS, probe);
    expect(ids).not.toContain("zalopay");
    expect(probe).toHaveBeenCalledTimes(PAY_APPS.filter((a) => a.scheme).length);
  });

  describe("with a package check (Android)", () => {
    const tcb = PAY_APPS.find((a) => a.id === "tcb")!;
    const none = async () => false;
    it("detects an installed package even when the scheme probe is false", async () => {
      const ids = await detectInstalledApps([tcb], none, async (p) => p === tcb.androidPackage);
      expect(ids).toEqual(["tcb"]);
    });
    it("does not detect a missing package even when the scheme answers", async () => {
      expect(await detectInstalledApps([tcb], async () => true, none)).toEqual([]);
    });
    it("uses the scheme when no package is known", async () => {
      const app = { ...tcb, androidPackage: undefined };
      expect(await detectInstalledApps([app], async () => true, none)).toEqual(["tcb"]);
    });
    it("falls back to the scheme when the package check throws", async () => {
      const boom = async () => {
        throw new Error("boom");
      };
      expect(await detectInstalledApps([tcb], async () => true, boom)).toEqual(["tcb"]);
      expect(await detectInstalledApps([tcb], none, boom)).toEqual([]);
    });
  });
  it("uses only the scheme without a package check (iOS)", async () => {
    const tcb = PAY_APPS.find((a) => a.id === "tcb")!;
    expect(await detectInstalledApps([{ ...tcb, androidPackage: "x.y" }], async () => true)).toEqual(["tcb"]);
  });
});
