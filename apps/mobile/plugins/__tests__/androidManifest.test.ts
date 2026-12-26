import { resolve } from "path";
import appJson from "../../app.json";
import { buildPayApps } from "../../src/lib/payConfirm/apps";
import SNAPSHOT from "../../src/lib/vietqr/bankApps.snapshot.json";

const BIND = "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE";
const root = resolve(__dirname, "../..");

/** Runs every local ./plugins/* entry of the resolved config against a bare manifest. */
function runLocalPlugins(): any {
  const modResults: any = { manifest: { application: [{ $: {} }] } };
  for (const entry of appJson.expo.plugins) {
    const [name, props] = Array.isArray(entry) ? entry : [entry, undefined];
    if (typeof name !== "string" || !name.startsWith("./plugins/")) continue;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const plugin = require(resolve(root, name));
    const cfg = plugin({ name: "x", slug: "x" }, props);
    cfg.mods.android.manifest({ ...cfg, modResults, modRequest: {} });
  }
  return modResults.manifest;
}

describe("Android manifest declares no notification access (#528)", () => {
  const manifest = runLocalPlugins();
  const json = JSON.stringify(manifest);

  it("has no NotificationListenerService or BIND permission", () => {
    expect(json).not.toContain("NotificationListenerService");
    expect(json).not.toContain(BIND);
    expect(manifest.application[0].service).toBeUndefined();
  });
  it("config lists no notification-listener plugin or permission", () => {
    expect(JSON.stringify(appJson.expo.plugins)).not.toContain("withNotificationListener");
    expect(appJson.expo.android.permissions.join(" ")).not.toContain("BIND_NOTIFICATION_LISTENER");
  });
  it("still ran the other local plugins (bank queries)", () => {
    expect(manifest.queries[0].intent.length).toBeGreaterThan(0);
  });
});

describe("Android manifest package visibility (#1089)", () => {
  const manifest = runLocalPlugins();
  const names: string[] = (manifest.queries?.[0]?.package ?? []).map((p: any) => p.$["android:name"]);

  it("lists the package of every pay app", () => {
    const wanted = buildPayApps(SNAPSHOT as any, "android")
      .map((a) => a.androidPackage)
      .filter(Boolean);
    expect(wanted).toContain("ops.namabank.com.vn");
    for (const pkg of wanted) expect(names).toContain(pkg);
  });
  it("has no duplicate package entries", () => {
    expect(new Set(names).size).toBe(names.length);
  });
  it("does not use QUERY_ALL_PACKAGES", () => {
    expect(JSON.stringify(manifest)).not.toContain("QUERY_ALL_PACKAGES");
    expect(JSON.stringify(appJson)).not.toContain("QUERY_ALL_PACKAGES");
  });
});
