import * as safeArea from "react-native-safe-area-context";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { eq } from "drizzle-orm";
import { act } from "react";
import { Keyboard, ScrollView } from "react-native";
import { fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

import {
  createBankAccountRepository,
  createGroupRepository,
  createProfileRepository,
  createTransactionRepository,
} from "@/db/repositories";
import { transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { vi } from "@/i18n/vi";
import { DEFAULT_CATEGORIES } from "@/lib/category/defaults";
import { setHapticsEnabled } from "@/lib/haptics";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GROUP_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GROUP_TEST_DB__: object;
}

let file: string;
function freshFile() {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-group-")), "test.db");
  global.__GROUP_TEST_DB__ = openTestDb(file).db;
}
const d = () => openTestDb(file).db as unknown as AnyDb;
const groupsRepo = () => createGroupRepository(d());
const account = (no: string, bin = "970407") => ({ bank_bin: bin, account_no: no, account_name: "HOANG LE" });

async function renderList() {
  await renderRouter("./app", { initialUrl: "/groups" });
  await screen.findByTestId("screen-groups");
}
async function renderEdit(id?: string) {
  await renderRouter("./app", { initialUrl: id ? `/group/edit?id=${id}` : "/group/edit" });
  await screen.findByTestId("screen-group-edit");
}
async function addMembers(...names: string[]) {
  for (const n of names) {
    await fireEvent.changeText(screen.getByTestId("member-add-input"), n);
    await fireEvent.press(screen.getByTestId("member-add"));
  }
}

describe("Nhóm list", () => {
  it("AC1: lists group with 0đ and members Hoàng (Tôi), An, Bình", async () => {
    freshFile();
    await createProfileRepository(d()).setDisplayName("Hoàng");
    const g = await groupsRepo().createGroup({
      name: "Đà Lạt",
      icon: "mountain",
      start_date: "2099-12-01",
      end_date: "2099-12-04",
      members: ["An", "Bình"],
    });
    await renderList();
    const card = await screen.findByTestId(`group-card-${g.id}`);
    expect(card.props.accessibilityLabel).toBe("Đà Lạt, Hoàng (Tôi), An, Bình");
    expect(screen.getByText("Đà Lạt")).toBeTruthy();
    expect(within(card).getByText("0đ")).toBeTruthy();
    expect(screen.getByText("3 thành viên · 01–04/12")).toBeTruthy();
  });

  it("AC4: tapping a group card opens /group/<id>", async () => {
    freshFile();
    const g = await groupsRepo().createGroup({ name: "Đà Lạt", members: ["An"] });
    await renderList();
    await fireEvent.press(await screen.findByTestId(`group-card-${g.id}`));
    await screen.findByTestId("screen-group-detail");
    expect(screen).toHavePathname(`/group/${g.id}`);
  });

  it("AC6: no groups shows empty state; create navigates to /group/edit", async () => {
    freshFile();
    await renderList();
    expect(await screen.findByText(vi.groups.emptyTitle)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("group-empty-create"));
    await screen.findByTestId("screen-group-edit");
    expect(screen).toHavePathname("/group/edit");
  });

  it("AC3: after profile rename to Minh, the list shows Minh", async () => {
    freshFile();
    await createProfileRepository(d()).setDisplayName("Hoàng");
    const g = await groupsRepo().createGroup({ name: "Đà Lạt", members: ["An"] });
    await createProfileRepository(d()).setDisplayName("Minh");
    await renderList();
    const card = await screen.findByTestId(`group-card-${g.id}`);
    expect(card.props.accessibilityLabel).toContain("Minh (Tôi)");
  });
});

describe("Tạo/sửa nhóm", () => {
  afterEach(() => jest.restoreAllMocks());

  it("keeps the header below the status bar", async () => {
    jest.spyOn(safeArea, "useSafeAreaInsets").mockReturnValue({ top: 30, bottom: 0, left: 0, right: 0 });
    await renderEdit();
    expect(screen.getByTestId("screen-header")).toHaveStyle({ marginTop: 30 });
  });

  it("AC1: creates Đà Lạt with icon, members and saves", async () => {
    freshFile();
    await renderEdit();
    await fireEvent.changeText(screen.getByTestId("group-name"), "Đà Lạt");
    await fireEvent.press(screen.getByTestId("group-icon-sea"));
    await addMembers("An", "Bình");
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect(await groupsRepo().listGroups()).toHaveLength(1));
    const [g] = await groupsRepo().listGroups();
    expect(g).toMatchObject({ name: "Đà Lạt", icon: "sea", total: 0 });
    expect(g.members.map((m) => m.displayName)).toEqual(["", "An", "Bình"]);
  });

  it("adds a member by submitting from the keyboard", async () => {
    freshFile();
    await renderEdit();
    await fireEvent.changeText(screen.getByTestId("group-name"), "Đà Lạt");
    const input = screen.getByTestId("member-add-input");
    await fireEvent.changeText(input, "An");
    await fireEvent(input, "submitEditing");
    expect(await screen.findByText("An")).toBeTruthy();
    expect(screen.getByTestId("member-add-input").props.value).toBe("");
    expect(screen.getByTestId("member-add-input").props.submitBehavior).toBe("submit");
    expect(screen.getByText(`${vi.groups.members} (2)`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect(await groupsRepo().listGroups()).toHaveLength(1));
    const [g] = await groupsRepo().listGroups();
    expect(g.members.map((m) => m.displayName)).toEqual(["", "An"]);
  });

  it("submitting the name field blurs it without saving or leaving", async () => {
    freshFile();
    await renderEdit();
    const name = screen.getByTestId("group-name");
    expect(name.props.submitBehavior).toBe("blurAndSubmit");
    await fireEvent.changeText(name, "Đà Lạt");
    await fireEvent(name, "submitEditing", { nativeEvent: { text: "Đà Lạt" } });
    expect(screen.getByTestId("screen-group-edit")).toBeTruthy();
    expect(await groupsRepo().listGroups()).toHaveLength(0);
  });

  it("submitEditing uses the event text even when state is stale", async () => {
    freshFile();
    await renderEdit();
    const input = screen.getByTestId("member-add-input");
    await fireEvent(input, "submitEditing", { nativeEvent: { text: "An" } });
    expect(screen.getByTestId("member-name-1")).toHaveTextContent("An");
    expect(screen.getByTestId("member-count")).toHaveTextContent(`${vi.groups.members} (2)`);
    expect(screen.getByTestId("member-add-input").props.value).toBe("");
  });

  it("pressing the title dismisses the keyboard and stays on the screen", async () => {
    freshFile();
    const spy = jest.spyOn(Keyboard, "dismiss");
    await renderEdit();
    await fireEvent.press(screen.getByTestId("group-edit-title"));
    expect(spy).toHaveBeenCalled();
    expect(screen.getByTestId("screen-group-edit")).toBeTruthy();
    spy.mockRestore();
  });

  it("submitting twice adds An then Bình", async () => {
    freshFile();
    await renderEdit();
    await fireEvent.changeText(screen.getByTestId("group-name"), "Đà Lạt");
    const input = screen.getByTestId("member-add-input");
    await fireEvent(input, "submitEditing", { nativeEvent: { text: "An" } });
    await fireEvent(input, "submitEditing", { nativeEvent: { text: "Bình" } });
    expect(screen.getByTestId("member-name-2")).toHaveTextContent("Bình");
    expect(screen.getByTestId("member-count")).toHaveTextContent(`${vi.groups.members} (3)`);
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect(await groupsRepo().listGroups()).toHaveLength(1));
    const [g] = await groupsRepo().listGroups();
    expect(g.members.map((m) => m.displayName)).toEqual(["", "An", "Bình"]);
  });

  it("whitespace event text adds nothing", async () => {
    freshFile();
    await renderEdit();
    const input = screen.getByTestId("member-add-input");
    await fireEvent(input, "submitEditing", { nativeEvent: { text: "   " } });
    expect(screen.getByText(`${vi.groups.members} (1)`)).toBeTruthy();
  });

  it("shows added members by testID and updates the count", async () => {
    freshFile();
    await renderEdit();
    await addMembers("An", "Bình");
    expect(screen.getByTestId("member-name-1")).toHaveTextContent("An");
    expect(screen.getByTestId("member-name-2")).toHaveTextContent("Bình");
    expect(screen.getByTestId("member-count")).toHaveTextContent(`${vi.groups.members} (3)`);
    expect(screen.getByTestId("member-add-input").props.value).toBe("");
  });

  it("blank submit adds nothing", async () => {
    freshFile();
    await renderEdit();
    const input = screen.getByTestId("member-add-input");
    await fireEvent.changeText(input, "   ");
    await fireEvent(input, "submitEditing");
    expect(screen.getByText(`${vi.groups.members} (1)`)).toBeTruthy();
  });

  it("footer hides while the keyboard is open", async () => {
    freshFile();
    const all: Record<string, Array<() => void>> = {};
    const spy = jest.spyOn(Keyboard, "addListener").mockImplementation(((event: string, cb: () => void) => {
      (all[event] ??= []).push(cb);
      return { remove: jest.fn() };
    }) as never);
    jest.spyOn(Keyboard, "isVisible").mockReturnValue(true);
    await renderEdit();
    expect(screen.getByTestId("group-save")).toBeTruthy();
    await fireEvent(screen.getByTestId("group-name"), "focus");
    await act(async () => {
      all.keyboardDidShow.forEach((cb) => cb());
    });
    expect(screen.queryByTestId("group-save")).toBeNull();
    await act(async () => {
      all.keyboardDidHide.forEach((cb) => cb());
    });
    expect(screen.getByTestId("group-save")).toBeTruthy();
    spy.mockRestore();
  });

  function mockKeyboardEvents() {
    const all: Record<string, Array<() => void>> = {};
    jest.spyOn(Keyboard, "addListener").mockImplementation(((event: string, cb: () => void) => {
      (all[event] ??= []).push(cb);
      return { remove: jest.fn() };
    }) as never);
    // Like RN: isVisible() is already true inside a didShow handler, so it must not decide anything.
    jest.spyOn(Keyboard, "isVisible").mockReturnValue(true);
    const show = () =>
      act(async () => {
        all.keyboardDidShow.forEach((cb) => cb());
      });
    return { show };
  }
  // Collects requestAnimationFrame callbacks so a test decides when "the next frame" comes.
  function queueFrames() {
    const queue: Array<() => void> = [];
    jest.spyOn(globalThis, "requestAnimationFrame").mockImplementation(((cb: () => void) => {
      queue.push(cb);
      return queue.length;
    }) as never);
    return () => act(async () => queue.splice(0).forEach((cb) => cb()));
  }

  it("a keyboardDidShow while no field of the page is focused does not hide Lưu nhóm (#950)", async () => {
    freshFile();
    const kb = mockKeyboardEvents();
    await renderEdit();
    await kb.show();
    expect(screen.getByTestId("group-save")).toBeTruthy();
  });

  it("Enter on the name shows Lưu nhóm again even when another show event follows (#950)", async () => {
    freshFile();
    const kb = mockKeyboardEvents();
    await renderEdit();
    const frame = queueFrames();
    const name = screen.getByTestId("group-name");
    await fireEvent(name, "focus");
    await kb.show();
    expect(screen.queryByTestId("group-save")).toBeNull();
    await fireEvent(name, "submitEditing", { nativeEvent: { text: "Đà Lạt" } });
    await fireEvent(name, "blur");
    await frame();
    await kb.show();
    expect(screen.getByTestId("group-save")).toBeTruthy();
    expect(screen.queryByTestId("discard-popup")).toBeNull();
  });

  it("after Enter, a keyboard still visible with no focused field is dismissed again (#993)", async () => {
    freshFile();
    jest.useFakeTimers();
    try {
      const kb = mockKeyboardEvents();
      const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
      await renderEdit();
      const name = screen.getByTestId("group-name");
      await fireEvent(name, "focus");
      await kb.show();
      await fireEvent(name, "blur");
      await fireEvent(name, "submitEditing", { nativeEvent: { text: "Đà Lạt" } });
      expect(dismiss).toHaveBeenCalledTimes(1);
      await act(async () => {
        jest.advanceTimersByTime(350);
      });
      expect(dismiss).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId("group-save")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it("focus jumping to the member field right after Enter does not hide Lưu nhóm (#993)", async () => {
    freshFile();
    const kb = mockKeyboardEvents();
    await renderEdit();
    const name = screen.getByTestId("group-name");
    await fireEvent(name, "focus");
    await kb.show();
    await fireEvent(name, "submitEditing", { nativeEvent: { text: "Đà Lạt" } });
    await fireEvent(name, "blur");
    await fireEvent(screen.getByTestId("member-add-input"), "focus");
    await kb.show();
    expect(screen.getByTestId("group-save")).toBeTruthy();
  });

  it("moving focus from the name to the member field keeps Lưu nhóm hidden (#950)", async () => {
    freshFile();
    const kb = mockKeyboardEvents();
    await renderEdit();
    const frame = queueFrames();
    await fireEvent(screen.getByTestId("group-name"), "focus");
    await kb.show();
    await fireEvent(screen.getByTestId("group-name"), "blur");
    await fireEvent(screen.getByTestId("member-add-input"), "focus");
    await frame();
    expect(screen.queryByTestId("group-save")).toBeNull();
  });

  it("a blur with no new focus and no keyboardDidHide shows Lưu nhóm on the next frame (#950)", async () => {
    freshFile();
    const kb = mockKeyboardEvents();
    await renderEdit();
    const frame = queueFrames();
    await fireEvent(screen.getByTestId("group-name"), "focus");
    await kb.show();
    expect(screen.queryByTestId("group-save")).toBeNull();
    await fireEvent(screen.getByTestId("group-name"), "blur");
    await frame();
    expect(screen.getByTestId("group-save")).toBeTruthy();
  });

  it("saving a member rename (input unmounts without blur) does not leave a stale focus (#950)", async () => {
    freshFile();
    const g = await groupsRepo().createGroup({ name: "Đà Lạt", members: ["Bình"] });
    const kb = mockKeyboardEvents();
    await renderEdit(g.id);
    await screen.findByTestId("member-rename-1");
    await fireEvent.press(screen.getByTestId("member-rename-1"));
    await fireEvent(screen.getByTestId("member-rename-input-1"), "focus");
    await kb.show();
    expect(screen.queryByTestId("group-save")).toBeNull();
    await fireEvent.press(screen.getByTestId("member-rename-save-1"));
    expect(screen.queryByTestId("member-rename-input-1")).toBeNull();
    await kb.show();
    expect(screen.getByTestId("group-save")).toBeTruthy();
  });

  it("submitting the group name dismisses the keyboard", async () => {
    freshFile();
    const spy = jest.spyOn(Keyboard, "dismiss");
    await renderEdit();
    await fireEvent(screen.getByTestId("group-name"), "submitEditing", { nativeEvent: { text: "Đà Lạt" } });
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("adding a member scrolls to the end after the content size changes", async () => {
    freshFile();
    await renderEdit();
    const scroller = screen.getByTestId("group-edit-scroll");
    const scrollToEnd = jest.spyOn(ScrollView.prototype, "scrollToEnd").mockImplementation(() => {});
    const rafQueue: Array<() => void> = [];
    const raf = jest.spyOn(globalThis, "requestAnimationFrame").mockImplementation(((cb: () => void) => {
      rafQueue.push(cb);
      return rafQueue.length;
    }) as never);
    const runRaf = () => rafQueue.splice(0).forEach((cb) => cb());
    scrollToEnd.mockClear();
    // No pending reveal: size changes do not scroll.
    await act(async () => {
      await fireEvent(scroller, "contentSizeChange", 300, 600);
    });
    expect(scrollToEnd).not.toHaveBeenCalled();
    const input = screen.getByTestId("member-add-input");
    for (const n of ["An", "Bình", "Cường"]) {
      await fireEvent(input, "submitEditing", { nativeEvent: { text: n } });
      const before = scrollToEnd.mock.calls.length;
      // The early frame scrolls but must not consume the pending reveal.
      await act(async () => {
        runRaf();
      });
      const afterRaf = scrollToEnd.mock.calls.length;
      await act(async () => {
        await fireEvent(scroller, "contentSizeChange", 300, 700);
      });
      expect(afterRaf).toBeGreaterThanOrEqual(before);
      expect(scrollToEnd.mock.calls.length).toBe(afterRaf + 1);
    }
    expect(screen.getByTestId("member-add-input").props.value).toBe("");
    // After the fallback window, a size change no longer scrolls.
    await act(async () => {
      jest.advanceTimersByTime(700);
    });
    const n0 = scrollToEnd.mock.calls.length;
    await act(async () => {
      await fireEvent(scroller, "contentSizeChange", 300, 800);
    });
    expect(scrollToEnd.mock.calls.length).toBe(n0);
    raf.mockRestore();
    scrollToEnd.mockRestore();
  });

  it("keyboard hide scrolls to the add row only after the member add field (#821)", async () => {
    freshFile();
    const all: Record<string, Array<() => void>> = {};
    const spy = jest.spyOn(Keyboard, "addListener").mockImplementation(((event: string, cb: () => void) => {
      (all[event] ??= []).push(cb);
      return { remove: jest.fn() };
    }) as never);
    await renderEdit();
    const scroller = screen.getByTestId("group-edit-scroll");
    const scrollToEnd = jest.spyOn(ScrollView.prototype, "scrollToEnd").mockImplementation(() => {});
    const rafQueue: Array<() => void> = [];
    const raf = jest.spyOn(globalThis, "requestAnimationFrame").mockImplementation(((cb: () => void) => {
      rafQueue.push(cb);
      return rafQueue.length;
    }) as never);
    const runRaf = () => rafQueue.splice(0).forEach((cb) => cb());
    const hide = async () => {
      await act(async () => {
        all.keyboardDidHide.forEach((cb) => cb());
      });
      await act(async () => {
        runRaf();
        await fireEvent(scroller, "contentSizeChange", 300, 700);
      });
    };
    // Name field: submit closes the keyboard, the page stays where it is.
    await fireEvent(screen.getByTestId("group-name"), "focus");
    await fireEvent.changeText(screen.getByTestId("group-name"), "Đà Lạt");
    await fireEvent(screen.getByTestId("group-name"), "submitEditing", { nativeEvent: { text: "Đà Lạt" } });
    scrollToEnd.mockClear();
    await hide();
    expect(scrollToEnd).not.toHaveBeenCalled();
    // Member add field: closing the keyboard still reveals the add row (#819). A real tap comes later than
    // the 400 ms window in which focus jumping after Enter is ignored (#993).
    const now = jest.spyOn(Date, "now").mockReturnValue(Date.now() + 1000);
    await fireEvent(screen.getByTestId("member-add-input"), "focus");
    now.mockRestore();
    scrollToEnd.mockClear();
    await hide();
    expect(scrollToEnd).toHaveBeenCalled();
    raf.mockRestore();
    scrollToEnd.mockRestore();
    spy.mockRestore();
  });

  it("AC2: preselects the default account and switching saves receiving_account_id", async () => {
    freshFile();
    const accounts = createBankAccountRepository(d());
    const first = await accounts.addAccount(account("190345676789"));
    const second = await accounts.addAccount(account("0456789123", "970423"));
    await accounts.setDefault(first.id);
    await renderEdit();
    await waitFor(() => expect(screen.getByTestId("group-account").props.children).toContain("6789"));
    await fireEvent.press(screen.getByTestId("group-account-change"));
    await fireEvent.press(await screen.findByTestId(`group-account-option-${second.id}`));
    await fireEvent.changeText(screen.getByTestId("group-name"), "Nhóm");
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect(await groupsRepo().listGroups()).toHaveLength(1));
    expect((await groupsRepo().listGroups())[0].receiving_account_id).toBe(second.id);
  });

  it("AC2: new group uses the default account", async () => {
    freshFile();
    const accounts = createBankAccountRepository(d());
    const first = await accounts.addAccount(account("190345676789"));
    await renderEdit();
    await waitFor(() => expect(screen.getByTestId("group-account").props.children).toContain("6789"));
    await fireEvent.changeText(screen.getByTestId("group-name"), "Nhóm");
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect(await groupsRepo().listGroups()).toHaveLength(1));
    expect((await groupsRepo().listGroups())[0].receiving_account_id).toBe(first.id);
  });

  it("AC3: Tôi row has no rename/remove; edit screen shows the live profile name", async () => {
    freshFile();
    await createProfileRepository(d()).setDisplayName("Hoàng");
    const g = await groupsRepo().createGroup({ name: "Đà Lạt", members: ["An"] });
    await createProfileRepository(d()).setDisplayName("Minh");
    await renderEdit(g.id);
    expect(await screen.findByText("(Minh)")).toBeTruthy();
    expect(screen.queryByTestId("member-rename-0")).toBeNull();
    expect(screen.queryByTestId("member-remove-0")).toBeNull();
    expect(screen.getByText(vi.groups.collector)).toBeTruthy();
  });

  it("AC4: member without transactions can be removed", async () => {
    freshFile();
    const g = await groupsRepo().createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
    await renderEdit(g.id);
    await fireEvent.press(await screen.findByTestId("member-remove-1"));
    expect(await screen.findByText(vi.groups.removeMemberTitle)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("member-remove-popup-confirm"));
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect((await groupsRepo().getGroup(g.id)).members).toHaveLength(2));
    expect((await groupsRepo().getGroup(g.id)).members.map((m) => m.displayName)).toEqual(["", "Bình"]);
  });

  it("AC2: cancelling the remove popup keeps the member", async () => {
    freshFile();
    const g = await groupsRepo().createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
    await renderEdit(g.id);
    await fireEvent.press(await screen.findByTestId("member-remove-1"));
    await fireEvent.press(await screen.findByTestId("member-remove-popup-cancel"));
    expect(screen.getByTestId("member-remove-1")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect((await groupsRepo().getGroup(g.id)).members).toHaveLength(3));
  });

  it("AC4: member with a transaction has no remove action but can be renamed", async () => {
    freshFile();
    const g = await groupsRepo().createGroup({ name: "Đà Lạt", members: ["Bình"] });
    const binh = g.members[1];
    const sqlite = openTestDb(file);
    const row = await createTransactionRepository(sqlite.db).create({
      type: "expense",
      amount: 50000,
      category_id: DEFAULT_CATEGORIES[0].id,
      occurred_at: "2026-12-02T05:00:00Z",
    });
    sqlite.db
      .update(transactions)
      .set({ group_id: g.id, paid_by_member_id: binh.id })
      .where(eq(transactions.id, row.id))
      .run();
    await renderEdit(g.id);
    await screen.findByTestId("member-rename-1");
    expect(screen.queryByTestId("member-remove-1")).toBeNull();
    await fireEvent.press(screen.getByTestId("member-rename-1"));
    await fireEvent.changeText(screen.getByTestId("member-rename-input-1"), "Bình Lê");
    await fireEvent.press(screen.getByTestId("member-rename-save-1"));
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () =>
      expect((await groupsRepo().getGroup(g.id)).members.map((m) => m.displayName)).toContain("Bình Lê"),
    );
  });

  it("AC5: whitespace name shows an error and creates no group", async () => {
    freshFile();
    await renderEdit();
    await fireEvent.changeText(screen.getByTestId("group-name"), "   ");
    await fireEvent.press(screen.getByTestId("group-save"));
    expect((await screen.findByTestId("group-error")).props.children).toBe(vi.groups.errors.name_required);
    expect(await groupsRepo().listGroups()).toHaveLength(0);
  });
});

describe("Tạo/sửa nhóm: dates and validation", () => {
  async function pickDate(testId: string, date: Date) {
    await fireEvent.press(screen.getByTestId(testId));
    const picker = await screen.findByTestId("datetime-picker");
    await fireEvent(picker, "onChange", { type: "set" }, date);
  }

  it("AC1: picks start and end dates, stores YYYY-MM-DD; clear resets to null", async () => {
    freshFile();
    await renderEdit();
    await fireEvent.changeText(screen.getByTestId("group-name"), "Đà Lạt");
    await pickDate("group-start-date", new Date(2026, 11, 1, 9));
    await pickDate("group-end-date", new Date(2026, 11, 4, 9));
    expect(screen.queryByTestId("datetime-picker")).toBeNull();
    expect(screen.getByText("01/12/2026")).toBeTruthy();
    expect(screen.getByText("04/12/2026")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect(await groupsRepo().listGroups()).toHaveLength(1));
    expect(await groupsRepo().listGroups()).toEqual([
      expect.objectContaining({ start_date: "2026-12-01", end_date: "2026-12-04" }),
    ]);
  });

  it("AC1: clear button resets a date to null", async () => {
    freshFile();
    await renderEdit();
    await fireEvent.changeText(screen.getByTestId("group-name"), "Đà Lạt");
    await pickDate("group-start-date", new Date(2026, 11, 1, 9));
    await fireEvent.press(screen.getByTestId("group-start-date-clear"));
    expect(screen.queryByTestId("group-start-date-clear")).toBeNull();
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect(await groupsRepo().listGroups()).toHaveLength(1));
    expect((await groupsRepo().listGroups())[0].start_date).toBeNull();
  });

  it("end before start shows group-error and writes nothing", async () => {
    freshFile();
    const g = await groupsRepo().createGroup({ name: "Cũ", members: ["An"] });
    await renderEdit(g.id);
    await screen.findByTestId("member-rename-1");
    await fireEvent.changeText(screen.getByTestId("group-name"), "Mới");
    await pickDate("group-start-date", new Date(2026, 11, 10, 9));
    await pickDate("group-end-date", new Date(2026, 11, 4, 9));
    await fireEvent.press(screen.getByTestId("group-save"));
    expect((await screen.findByTestId("group-error")).props.children).toBe(vi.groups.errors.invalid_dates);
    expect((await groupsRepo().getGroup(g.id)).name).toBe("Cũ");
  });

  it("blank member rename shows group-error and leaves the stored group unchanged", async () => {
    freshFile();
    const g = await groupsRepo().createGroup({ name: "Cũ", members: ["An"] });
    await renderEdit(g.id);
    await fireEvent.changeText(await screen.findByTestId("group-name"), "Mới");
    await fireEvent.press(await screen.findByTestId("member-rename-1"));
    await fireEvent.changeText(screen.getByTestId("member-rename-input-1"), "  ");
    await fireEvent.press(screen.getByTestId("group-save"));
    expect((await screen.findByTestId("group-error")).props.children).toBe(vi.groups.errors.member_name_required);
    const stored = await groupsRepo().getGroup(g.id);
    expect(stored.name).toBe("Cũ");
    expect(stored.members.map((m) => m.displayName)).toEqual(["", "An"]);
  });
});

describe("Tạo/sửa nhóm: haptics", () => {
  const Haptics = jest.requireMock("expo-haptics");
  beforeEach(() => {
    jest.clearAllMocks();
    setHapticsEnabled(true);
  });
  afterEach(() => setHapticsEnabled(true));

  async function pickDate(testId: string, date: Date) {
    await fireEvent.press(screen.getByTestId(testId));
    await fireEvent(await screen.findByTestId("datetime-picker"), "onChange", { type: "set" }, date);
  }

  it("AC3: an empty name fires one error haptic and shows the message", async () => {
    freshFile();
    await renderEdit();
    await fireEvent.press(screen.getByTestId("group-save"));
    expect((await screen.findByTestId("group-error")).props.children).toBe(vi.groups.errors.name_required);
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.notificationAsync).toHaveBeenCalledWith("error");
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it("AC3: an empty member name fires one error haptic and shows the message", async () => {
    freshFile();
    const g = await groupsRepo().createGroup({ name: "Cũ", members: ["An"] });
    await renderEdit(g.id);
    await fireEvent.press(await screen.findByTestId("member-rename-1"));
    await fireEvent.changeText(screen.getByTestId("member-rename-input-1"), "  ");
    await fireEvent.press(screen.getByTestId("group-save"));
    expect((await screen.findByTestId("group-error")).props.children).toBe(vi.groups.errors.member_name_required);
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it("AC3: invalid dates fire one error haptic and show the message", async () => {
    freshFile();
    await renderEdit();
    await fireEvent.changeText(screen.getByTestId("group-name"), "Đà Lạt");
    await pickDate("group-start-date", new Date(2026, 11, 10, 9));
    await pickDate("group-end-date", new Date(2026, 11, 4, 9));
    await fireEvent.press(screen.getByTestId("group-save"));
    expect((await screen.findByTestId("group-error")).props.children).toBe(vi.groups.errors.invalid_dates);
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it("AC1: a valid save fires one light haptic and no error haptic", async () => {
    freshFile();
    await renderEdit();
    await fireEvent.changeText(screen.getByTestId("group-name"), "Đà Lạt");
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect(await groupsRepo().listGroups()).toHaveLength(1));
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith("light");
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it("AC4: disabled haptics stay silent and behaviour is unchanged", async () => {
    setHapticsEnabled(false);
    freshFile();
    await renderEdit();
    await fireEvent.press(screen.getByTestId("group-save"));
    expect((await screen.findByTestId("group-error")).props.children).toBe(vi.groups.errors.name_required);
    await fireEvent.changeText(screen.getByTestId("group-name"), "Đà Lạt");
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect(await groupsRepo().listGroups()).toHaveLength(1));
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });
});

describe("Tạo/Sửa nhóm: field focus and leaving (#722)", () => {
  async function openCreate() {
    freshFile();
    await renderList();
    await fireEvent.press(await screen.findByTestId("group-empty-create"));
    await screen.findByTestId("screen-group-edit");
  }

  it("AC1: the member field stays ready after Enter and after Thêm", async () => {
    freshFile();
    await renderEdit();
    const input = screen.getByTestId("member-add-input");
    // The real focus is checked by the Maestro flow group-members-keyboard.
    expect(input.props.submitBehavior).toBe("submit");
    await fireEvent.changeText(input, "An");
    await fireEvent(input, "submitEditing");
    await screen.findByTestId("member-name-1");
    await fireEvent.changeText(screen.getByTestId("member-add-input"), "Bình");
    await fireEvent.press(screen.getByTestId("member-add"));
    await screen.findByTestId("member-name-2");
    expect(screen.getByTestId("member-add-input").props.value).toBe("");
  });

  it("AC2: three members via submitEditing in a row", async () => {
    freshFile();
    await renderEdit();
    for (const name of ["An", "Bình", "Chi"]) {
      await fireEvent.changeText(screen.getByTestId("member-add-input"), name);
      await fireEvent(screen.getByTestId("member-add-input"), "submitEditing");
      expect(screen.getByTestId("member-add-input").props.value).toBe("");
    }
    expect(screen.getByTestId("member-name-1")).toHaveTextContent("An");
    expect(screen.getByTestId("member-name-2")).toHaveTextContent("Bình");
    expect(screen.getByTestId("member-name-3")).toHaveTextContent("Chi");
    expect(screen.getByTestId("member-count")).toHaveTextContent(/\(4\)/);
  });

  it("AC2: an untouched form closes at once", async () => {
    await openCreate();
    await fireEvent.press(screen.getByTestId("group-close"));
    await screen.findByTestId("screen-groups");
    expect(screen.queryByText(vi.discardChanges.title)).toBeNull();
  });

  it("AC2: a changed form asks; Ở lại keeps it, Bỏ leaves", async () => {
    await openCreate();
    await fireEvent.changeText(screen.getByTestId("group-name"), "Đà Lạt");
    await fireEvent(screen.getByTestId("group-name"), "submitEditing", { nativeEvent: { text: "Đà Lạt" } });
    await fireEvent.press(screen.getByTestId("group-close"));
    expect(await screen.findByText(vi.discardChanges.title)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("discard-popup-cancel"));
    await waitFor(() => expect(screen.queryByTestId("discard-popup-cancel")).toBeNull());
    expect(screen.getByTestId("group-name").props.value).toBe("Đà Lạt");
    await fireEvent.press(screen.getByTestId("group-close"));
    await fireEvent.press(await screen.findByTestId("discard-popup-confirm"));
    await screen.findByTestId("screen-groups");
  });

  it("AC2: a typed member name alone counts as a change", async () => {
    await openCreate();
    await fireEvent.changeText(screen.getByTestId("member-add-input"), "An");
    await fireEvent.press(screen.getByTestId("group-close"));
    expect(await screen.findByText(vi.discardChanges.title)).toBeTruthy();
  });

  it("AC2: saving leaves without asking", async () => {
    await openCreate();
    await fireEvent.changeText(screen.getByTestId("group-name"), "Đà Lạt");
    await fireEvent.press(screen.getByTestId("group-save"));
    await screen.findByTestId("screen-groups");
    expect(screen.queryByText(vi.discardChanges.title)).toBeNull();
  });

  describe("Sửa nhóm", () => {
    async function openEdit() {
      freshFile();
      const g = await groupsRepo().createGroup({ name: "Cũ", members: ["An", "Bình"] });
      await renderRouter("./app", { initialUrl: `/group/${g.id}` });
      await fireEvent.press(await screen.findByTestId("group-edit"));
      await screen.findByTestId("member-rename-1");
      return g;
    }

    it("AC2: closing an unchanged Sửa nhóm leaves at once", async () => {
      await openEdit();
      await fireEvent.press(screen.getByTestId("group-close"));
      await screen.findByTestId("group-edit");
      expect(screen.queryByText(vi.discardChanges.title)).toBeNull();
    });

    it("AC2: renaming a member then ✕ asks", async () => {
      await openEdit();
      await fireEvent.press(screen.getByTestId("member-rename-1"));
      await fireEvent.changeText(screen.getByTestId("member-rename-input-1"), "Anh");
      await fireEvent.press(screen.getByTestId("member-rename-save-1"));
      await fireEvent.press(screen.getByTestId("group-close"));
      expect(await screen.findByText(vi.discardChanges.title)).toBeTruthy();
    });

    it("AC2: removing a member then ✕ asks", async () => {
      await openEdit();
      await fireEvent.press(screen.getByTestId("member-remove-1"));
      const confirm = screen.queryByTestId("member-remove-popup-confirm");
      if (confirm) await fireEvent.press(confirm);
      await fireEvent.press(screen.getByTestId("group-close"));
      expect(await screen.findByText(vi.discardChanges.title)).toBeTruthy();
    });

    it("AC2: saving after a change leaves without asking", async () => {
      const g = await openEdit();
      await fireEvent.changeText(screen.getByTestId("group-name"), "Mới");
      await fireEvent.press(screen.getByTestId("group-save"));
      await waitFor(async () => expect((await groupsRepo().getGroup(g.id)).name).toBe("Mới"));
      await screen.findByTestId("group-edit");
      expect(screen.queryByText(vi.discardChanges.title)).toBeNull();
    });
  });
});
