import { Platform } from "react-native";
import { canOpenURL } from "expo-linking";

import { isPackageInstalled } from "../../../modules/bank-hand-off";
import { e2eCanOpen } from "@/e2e/installedApps";
import { isE2E } from "@/e2e/isE2E";

import { PAY_APPS } from "./apps";
import { detectInstalledApps } from "./installedApps";

/** Ids of the pay apps installed on this phone (E2E: fixture). Any failure means "none detected". */
export async function getInstalledPayApps(): Promise<string[]> {
  try {
    const e2e = isE2E();
    const hasPackage = !e2e && Platform.OS === "android" ? isPackageInstalled : undefined;
    return await detectInstalledApps(PAY_APPS, e2e ? e2eCanOpen : canOpenURL, hasPackage);
  } catch {
    return [];
  }
}
