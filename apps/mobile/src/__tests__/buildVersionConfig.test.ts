import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { ConfigContext, ExpoConfig } from "expo/config";

import appConfig from "../../app.config";

jest.mock("node:child_process", () => ({ execFileSync: jest.fn() }));

const root = resolve(__dirname, "../..");
const json = (file: string) => JSON.parse(readFileSync(resolve(root, file), "utf8"));
const base = json("app.json").expo as ExpoConfig;
const git = execFileSync as jest.Mock;
const build = () => appConfig({ config: base } as ConfigContext);

const saved = process.env.EXPO_PUBLIC_BUILD_SHA;
beforeEach(() => {
  delete process.env.EXPO_PUBLIC_BUILD_SHA;
  git.mockReset().mockReturnValue("3410dce\n");
});
afterAll(() => {
  if (saved === undefined) delete process.env.EXPO_PUBLIC_BUILD_SHA;
  else process.env.EXPO_PUBLIC_BUILD_SHA = saved;
});

describe("#616 build version", () => {
  it("AC2: takes the hash from EXPO_PUBLIC_BUILD_SHA first", () => {
    process.env.EXPO_PUBLIC_BUILD_SHA = "30d8407";
    expect(build().extra?.buildSha).toBe("30d8407");
  });

  it("AC2: falls back to git", () => {
    expect(build().extra?.buildSha).toBe("3410dce");
    expect(git).toHaveBeenCalledWith("git", ["rev-parse", "--short", "HEAD"], expect.anything());
  });

  it("AC3: is empty when git is not available", () => {
    git.mockImplementation(() => {
      throw new Error("not a git repository");
    });
    expect(build().extra?.buildSha).toBe("");
  });

  it("AC6: never exposes a value that is not a short hash", () => {
    process.env.EXPO_PUBLIC_BUILD_SHA = "/home/hoang/moneymates";
    expect(build().extra?.buildSha).toBe("3410dce");
    git.mockReturnValue("/home/hoang/moneymates");
    expect(build().extra?.buildSha).toBe("");
  });

  it("AC5: the app config, package.json and its lockfile agree on 1.1.0", () => {
    expect(build().version).toBe("1.1.0");
    expect(json("package.json").version).toBe("1.1.0");
    expect(json("package-lock.json").version).toBe("1.1.0");
  });

  it("AC5: the version code is above the installed 0.1.x builds, which used the default 1", () => {
    expect(build().android?.versionCode).toBeGreaterThan(1);
  });

  it("keeps the rest of app.json", () => {
    const { extra: _extra, ...rest } = build();
    expect(rest).toEqual(base);
  });
});
