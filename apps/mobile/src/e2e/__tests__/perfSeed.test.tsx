import { render, screen, waitFor } from "@testing-library/react-native";
import * as Linking from "expo-linking";
import fs from "node:fs";
import path from "node:path";
import { Text } from "react-native";

import { db } from "@/db/client";
import { groups, transactions } from "@/db/schema";

import { PerfSeedGate } from "../PerfSeedGate";
import { wantsFxGroup, wantsFxRate, wantsFxSummary, fxSeedGroupOf } from "../fxSeed";
import { wantsPerfSeed } from "../perfSeed";

const SEED_URL = "moneymates:///?e2e_perf_seed=1";
const initialUrl = jest.spyOn(Linking, "getInitialURL");
const mount = () =>
  render(
    <PerfSeedGate>
      <Text>home</Text>
    </PerfSeedGate>,
  );

afterEach(() => {
  delete process.env.EXPO_PUBLIC_E2E;
  initialUrl.mockReset();
});

it("reads the launch parameter", () => {
  expect(wantsPerfSeed(SEED_URL)).toBe(true);
  expect(wantsPerfSeed("moneymates:///?a=1&e2e_perf_seed=1#x")).toBe(true);
  expect(wantsPerfSeed("moneymates:///?e2e_perf_seed=10")).toBe(false);
  expect(wantsPerfSeed(null)).toBe(false);
});

describe("PerfSeedGate (#580 AC4)", () => {
  it("never reads the URL or seeds outside E2E mode", async () => {
    initialUrl.mockResolvedValue(SEED_URL);
    await mount();
    expect(screen.getByText("home")).toBeTruthy();
    expect(initialUrl).not.toHaveBeenCalled();
    expect(await db.select().from(groups)).toHaveLength(0);
  });

  it("starts an E2E build without the parameter on an empty database", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    initialUrl.mockResolvedValue("moneymates:///");
    await mount();
    expect(await screen.findByText("home")).toBeTruthy();
    expect(await db.select().from(groups)).toHaveLength(0);
  });

  it("seeds the app database before the first screen in E2E mode", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    initialUrl.mockResolvedValue(SEED_URL);
    await mount();
    await waitFor(() => expect(screen.getByText("home")).toBeTruthy(), { timeout: 20_000 });
    expect(await db.select({ id: groups.id }).from(groups)).toHaveLength(30);
    expect(await db.select({ id: transactions.id }).from(transactions)).toHaveLength(5000);
  });
});

it("the Maestro flow launches a stopped app with the seed parameter and checks seeded data", () => {
  const flow = fs.readFileSync(path.join(__dirname, "../../../.maestro/perf-seed.yaml"), "utf8");
  expect(flow.indexOf("- stopApp")).toBeLessThan(flow.indexOf(`openLink: "${SEED_URL}"`));
  expect(flow).toContain("30 nhóm");
});

describe("USD group seed (#874)", () => {
  it("wantsFxPay matches only e2e_fx_group=pay (#882)", () => {
    const { wantsFxPay, wantsFxSummary, wantsFxRate } = require("../fxSeed");
    expect(wantsFxPay("moneymates:///?e2e_fx_group=pay")).toBe(true);
    expect(wantsFxPay("moneymates:///?e2e_fx_group=summary")).toBe(false);
    expect(wantsFxGroup("moneymates:///?e2e_fx_group=pay")).toBe(true);
    expect(wantsFxSummary("moneymates:///?e2e_fx_group=pay")).toBe(true);
    expect(wantsFxRate("moneymates:///?e2e_fx_group=pay")).toBe(true);
    expect(wantsFxPay(null)).toBe(false);
  });

  it("reads the launch parameter", () => {
    expect(wantsFxGroup("moneymates:///?e2e_fx_group=1")).toBe(true);
    expect(wantsFxGroup("moneymates:///?e2e_fx_group=10")).toBe(false);
    expect(wantsFxGroup(null)).toBe(false);
    expect(wantsFxGroup("moneymates:///?e2e_fx_group=norate")).toBe(true);
    expect(wantsFxSummary("moneymates:///?e2e_fx_group=norate")).toBe(true);
    expect(wantsFxRate("moneymates:///?e2e_fx_group=norate")).toBe(false);
  });

  it("picks the Bangkok and Tokyo seed groups (#902)", () => {
    expect(wantsFxGroup("moneymates:///?e2e_fx_group=bangkok")).toBe(true);
    expect(fxSeedGroupOf("moneymates:///?e2e_fx_group=bangkok")).toEqual({ name: "Bangkok", currency: "USD" });
    expect(fxSeedGroupOf("moneymates:///?e2e_fx_group=tokyo")).toEqual({ name: "Tokyo", currency: "JPY" });
    expect(fxSeedGroupOf("moneymates:///?e2e_fx_group=1")).toEqual({ name: "New York", currency: "USD" });
  });

  it("creates the group New York in USD with three members", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    initialUrl.mockResolvedValue("moneymates:///?e2e_fx_group=1");
    await mount();
    expect(await screen.findByText("home")).toBeTruthy();
    const rows = await db.select().from(groups);
    expect(rows.filter((g) => g.name === "New York").map((g) => g.currency)).toEqual(["USD"]);
  });

  it("the Maestro flow starts from the seed and checks the USD amount", () => {
    const flow = fs.readFileSync(path.join(__dirname, "../../../.maestro/group-currency-usd.yaml"), "utf8");
    expect(flow.indexOf("- stopApp")).toBeLessThan(flow.indexOf("e2e_fx_group=1"));
    expect(flow).toContain("12,50 USD");
  });
});

describe("group seeds Bangkok and Tokyo (#902)", () => {
  it("reads the group of the launch parameter", () => {
    expect(fxSeedGroupOf("moneymates:///?e2e_fx_group=bangkok")).toEqual({ name: "Bangkok", currency: "USD" });
    expect(fxSeedGroupOf("moneymates:///?e2e_fx_group=tokyo")).toEqual({ name: "Tokyo", currency: "JPY" });
    expect(fxSeedGroupOf("moneymates:///?e2e_fx_group=1")).toEqual({ name: "New York", currency: "USD" });
    expect(fxSeedGroupOf("moneymates:///?e2e_fx_group=paris")).toEqual({ name: "New York", currency: "USD" });
  });
});
