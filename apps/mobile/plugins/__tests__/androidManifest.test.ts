import { resolve } from "path";
import appJson from "../../app.json";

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
