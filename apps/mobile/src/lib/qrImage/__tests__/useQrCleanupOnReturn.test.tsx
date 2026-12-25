import { renderHook } from "@testing-library/react-native";
import { AppState } from "react-native";

import { useToast } from "@/stores/toast";

import { useQrCleanupOnReturn } from "../useQrCleanupOnReturn";

const mockDelete = jest.fn(async () => undefined);

jest.mock("@/db/RepositoriesProvider", () => ({ useRepositories: () => ({ handOffs: {} }) }));
jest.mock("../mediaLibrary", () => ({ getQrMediaLibrary: () => ({}) }));
jest.mock("../delete", () => ({ createQrImageDeleter: () => ({ deletePendingOnReturn: mockDelete }) }));

describe("useQrCleanupOnReturn", () => {
  let listener: (state: string) => void;
  beforeEach(() => {
    mockDelete.mockClear();
    useToast.setState({ text: null } as never);
    jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, cb: (s: string) => void) => {
      listener = cb;
      return { remove: jest.fn() };
    }) as never);
  });

  it("deletes the QR photos once on return, silently", async () => {
    await renderHook(() => useQrCleanupOnReturn());
    listener("active");
    expect(mockDelete).not.toHaveBeenCalled();
    listener("background");
    listener("active");
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect((useToast.getState() as { text: string | null }).text).toBeNull();
  });
});
