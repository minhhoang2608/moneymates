const { withAndroidManifest } = require("expo/config-plugins");
const SNAPSHOT = require("../src/lib/vietqr/bankApps.snapshot.json");

/** Adds <queries><intent> and <queries><package> entries so Linking.canOpenURL can see which bank/wallet apps are installed (Android 11+). */
module.exports = function withAndroidQueries(config, { schemes = [], packages = [] } = {}) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.queries = manifest.queries ?? [{}];
    const queries = manifest.queries[0];
    queries.intent = queries.intent ?? [];
    for (const scheme of schemes) {
      const exists = queries.intent.some((i) => i.data?.some((d) => d.$["android:scheme"] === scheme));
      if (exists) continue;
      queries.intent.push({
        action: [{ $: { "android:name": "android.intent.action.VIEW" } }],
        category: [{ $: { "android:name": "android.intent.category.BROWSABLE" } }],
        data: [{ $: { "android:scheme": scheme } }],
      });
    }
    // Package visibility for isPackageInstalled: every package of the bundled snapshot, plus the extra wallets.
    const wanted = [...SNAPSHOT.apps.map((a) => a.android_package), ...packages].filter(Boolean);
    queries.package = queries.package ?? [];
    for (const name of wanted) {
      if (queries.package.some((p) => p.$["android:name"] === name)) continue;
      queries.package.push({ $: { "android:name": name } });
    }
    return cfg;
  });
};
