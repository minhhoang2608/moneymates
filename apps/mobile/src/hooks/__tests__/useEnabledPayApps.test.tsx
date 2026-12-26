import { renderHook, waitFor } from "@testing-library/react-native";

import { getInstalledPayApps } from "@/lib/payConfirm/getInstalledPayApps";

import { useEnabledPayApps } from "../useEnabledPayApps";

const mockPrefs = {
  hasChosen: jest.fn(),
  getEnabledApps: jest.fn(),
  setEnabledOrder: jest.fn(),
  setEnabled: jest.fn(),
};
jest.mock("@/db/RepositoriesProvider", () => ({ useRepositories: () => ({ paymentAppPrefs: mockPrefs }) }));
jest.mock("@/lib/payConfirm/getInstalledPayApps", () => ({ getInstalledPayApps: jest.fn(async () => ["tcb"]) }));

describe("useEnabledPayApps (#1089)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("keeps the saved list and order and never detects when the user has chosen", async () => {
    mockPrefs.hasChosen.mockResolvedValue(true);
    mockPrefs.getEnabledApps.mockResolvedValue(["vcb", "momo"]);
    const { result } = await renderHook(() => useEnabledPayApps());
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.enabled).toEqual(["vcb", "momo"]);
    expect(getInstalledPayApps).not.toHaveBeenCalled();
    expect(mockPrefs.setEnabledOrder).not.toHaveBeenCalled();
  });
});
