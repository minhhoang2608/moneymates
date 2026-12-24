import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { StyleSheet } from "react-native";

import { createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import { transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { notifyVoiceSaved } from "@/lib/voice/afterVoiceSave";
import { useMate } from "@/stores/mate";
import { useThemeStore } from "@/stores/theme";
import { darkColors, lightColors } from "@/theme/tokens";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__MATE_TEST_DB__ as never)[key] });
  return { db };
});
jest.mock("@/lib/network/useIsOnline", () => ({ useIsOnline: () => true }));
jest.setTimeout(20000);

declare global {
  var __MATE_TEST_DB__: object;
}

const db = () => global.__MATE_TEST_DB__ as unknown as AnyDb;
const rows = async () => (await db().select().from(transactions)).filter((r) => !r.deleted_at);

beforeEach(() => {
  global.__MATE_TEST_DB__ = openTestDb().db;
  useMate.getState().reset();
  useThemeStore.setState({ preference: "light", hydrated: true });
});

async function openMate() {
  await renderRouter("./app", { initialUrl: "/groups" });
  await fireEvent.press(await screen.findByTestId("mate-button", {}, { timeout: 5000 }));
  await screen.findByTestId("mate-group");
}

async function say(text: string) {
  await fireEvent.changeText(screen.getByTestId("mate-input"), text);
  await fireEvent.press(screen.getByTestId("mate-send"));
}

const daLat = () => createGroupRepository(db()).createGroup({ name: "Đà Lạt 12/2026", members: ["An", "Bình", "Chi"] });

it("AC1: saves, shows the card, and Sửa lại opens the edit form with Xoá and comes back to the chat", async () => {
  await daLat();
  await openMate();
  expect(screen.getByTestId("group-card-name")).toHaveTextContent("Đà Lạt 12/2026");
  await say("An trả lẩu 800k");
  expect(await screen.findByTestId("mate-card-name")).toHaveTextContent("Lẩu");
  expect(screen.getByTestId("mate-card-amount")).toHaveTextContent("800.000đ");
  expect(screen.getByTestId("mate-card-meta")).toHaveTextContent("An trả · chia đều 4 người · Ăn uống");
  expect(screen.getByText("Đã thêm vào Đà Lạt 12/2026")).toBeTruthy();

  await fireEvent.press(screen.getByTestId("mate-card-fix"));
  expect(await screen.findByTestId("delete-button")).toBeTruthy();
  expect(useMate.getState().open).toBe(false);
  await fireEvent.changeText(screen.getByTestId("amount-input"), "900000");
  await fireEvent.press(screen.getByTestId("save-button"));
  await waitFor(() => expect(useMate.getState().open).toBe(true));
  await waitFor(() => expect(screen.getByTestId("mate-card-amount")).toHaveTextContent("900.000đ"));
});

it("AC4: Tạo nhóm opens the group form and the sentence is saved in the new group", async () => {
  await openMate();
  await say("Trip Vũng Tàu, mình trả khách sạn 1tr2");
  await fireEvent.press(await screen.findByTestId("mate-action-0"));
  await screen.findByTestId("screen-group-edit");
  await fireEvent.changeText(screen.getByTestId("group-name"), "Vũng Tàu");
  await fireEvent.press(screen.getByTestId("group-save"));
  expect(await screen.findByTestId("mate-card-name", {}, { timeout: 5000 })).toHaveTextContent("Khách sạn");
  expect(screen.getByText("Đã thêm vào Vũng Tàu")).toBeTruthy();
  expect(await rows()).toHaveLength(1);
});

it("leaving Tạo nhóm without saving records nothing", async () => {
  await daLat();
  await openMate();
  await say("Trip Vũng Tàu, mình trả khách sạn 1tr2");
  await fireEvent.press(await screen.findByText("Tạo nhóm Vũng Tàu"));
  await waitFor(() => expect(screen.getByTestId("group-name").props.value).toBe("Vũng Tàu"));
  await fireEvent.press(screen.getByTestId("group-close"));
  await waitFor(() => expect(useMate.getState().open).toBe(true));
  await act(async () => {});
  expect(await rows()).toHaveLength(0);
});

it("Chọn nhóm khác saves in the group picked from the sheet", async () => {
  const g = await daLat();
  await openMate();
  await say("Trip Vũng Tàu, mình trả khách sạn 1tr2");
  await fireEvent.press(await screen.findByText("Chọn nhóm khác"));
  await fireEvent.press(await screen.findByTestId(`target-row-${g.id}`));
  expect(await screen.findByTestId("mate-card-amount")).toHaveTextContent("1.200.000đ");
});

it("AC5: Nhập tay opens the add sheet with the sentence", async () => {
  await daLat();
  await openMate(); // no API in tests: the call fails like a phone without network
  await say("ăn tối 200k 300k");
  await fireEvent.press(await screen.findByTestId("mate-action-1"));
  await screen.findByTestId("add-expense-sheet");
  expect(screen.getByTestId("note-input").props.value).toBe("ăn tối 200k 300k");
  expect(screen.getByTestId("group-card-name")).toHaveTextContent("Đà Lạt 12/2026");
});

it("AC3 (#722): closing the form opened by Nhập tay returns to the chat, which still has its messages", async () => {
  await daLat();
  await openMate();
  await say("ăn tối 200k 300k");
  await fireEvent.press(await screen.findByTestId("mate-action-1"));
  await screen.findByTestId("add-expense-sheet");
  expect(useMate.getState().open).toBe(false);
  // Mate's own sentence prefilled in the form is not a change the user made.
  await fireEvent.press(screen.getByTestId("close-button"));
  await waitFor(() => expect(useMate.getState().open).toBe(true));
  expect(screen.queryByText("Bỏ thay đổi?")).toBeNull();
  expect(await screen.findByText("ăn tối 200k 300k")).toBeTruthy();
});

it("AC2 (#722): a changed Thêm chi tiêu asks before closing; Ở lại keeps it, Bỏ closes", async () => {
  await daLat();
  await openMate();
  await say("ăn tối 200k 300k");
  await fireEvent.press(await screen.findByTestId("mate-action-1"));
  await screen.findByTestId("add-expense-sheet");
  await fireEvent.changeText(screen.getByTestId("note-input"), "ăn tối với cả nhóm");
  await fireEvent.press(screen.getByTestId("close-button"));
  expect(await screen.findByText("Bỏ thay đổi?")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("discard-popup-cancel"));
  expect(screen.getByTestId("note-input").props.value).toBe("ăn tối với cả nhóm");
  await fireEvent.press(screen.getByTestId("close-button"));
  await fireEvent.press(await screen.findByTestId("discard-popup-confirm"));
  await waitFor(() => expect(useMate.getState().open).toBe(true));
});

async function openManualFromMate() {
  await daLat();
  await openMate();
  await say("ăn tối 200k 300k");
  await fireEvent.press(await screen.findByTestId("mate-action-1"));
  await screen.findByTestId("add-expense-sheet");
}

it("AC2 (#722): saving a Thêm chi tiêu closes without the discard popup", async () => {
  await openManualFromMate();
  await fireEvent.changeText(screen.getByTestId("amount-input"), "200000");
  await fireEvent.press(await screen.findByTestId("save-button"));
  await waitFor(() => expect(useMate.getState().open).toBe(true));
  expect(screen.queryByText("Bỏ thay đổi?")).toBeNull();
  expect(await rows()).toHaveLength(1);
});

it("AC2 (#722): opening an expense to edit and pressing ✕ without changes closes at once", async () => {
  await daLat();
  await openMate();
  await say("An trả lẩu 800k");
  await fireEvent.press(await screen.findByTestId("mate-card-fix"));
  await screen.findByTestId("delete-button");
  await fireEvent.press(screen.getByTestId("close-button"));
  await waitFor(() => expect(useMate.getState().open).toBe(true));
  expect(screen.queryByText("Bỏ thay đổi?")).toBeNull();
});

it("AC2 (#722): after Lưu, thêm tiếp the cleared form closes without asking", async () => {
  await openManualFromMate();
  await fireEvent.changeText(screen.getByTestId("amount-input"), "200000");
  await fireEvent.press(await screen.findByTestId("save-another-button"));
  await waitFor(async () => expect(await rows()).toHaveLength(1));
  await waitFor(() => expect(screen.getByTestId("amount-input").props.value).toBe(""));
  await fireEvent.press(screen.getByTestId("close-button"));
  await waitFor(() => expect(useMate.getState().open).toBe(true));
  expect(screen.queryByText("Bỏ thay đổi?")).toBeNull();
});

it("a voice expense saved in Thêm chi tiêu opens Mate with its card", async () => {
  const { id } = await daLat();
  const { members } = await createGroupRepository(db()).getGroup(id);
  const row = await createGroupExpenseRepository(db()).createGroupExpense({
    groupId: id,
    amount: 400_000,
    payerMemberId: members[2].id,
    splitMode: "equal",
    shares: members.map((m) => ({ memberId: m.id })),
    occurredAt: new Date().toISOString(),
    note: "Tiền xăng",
    source: "voice",
  });
  await renderRouter("./app", { initialUrl: "/groups" });
  await screen.findByTestId("mate-button", {}, { timeout: 5000 });
  await act(async () => {
    expect(notifyVoiceSaved(row.id)).toBe(true);
  });
  expect(await screen.findByTestId("mate-card-name")).toHaveTextContent("Tiền xăng");
  expect(screen.getByTestId("mate-card-meta")).toHaveTextContent(/^Bình trả · chia đều 4 người/);
});

it.each([
  ["light", lightColors],
  ["dark", darkColors],
] as const)("%s: card, notice and buttons use the theme", async (preference, colors) => {
  useThemeStore.setState({ preference, hydrated: true });
  await daLat();
  await createGroupRepository(db()).createGroup({ name: "Long An 01/2027", members: ["An"] });
  await openMate();
  await say("Trip Đà Lạt, hôm qua An trả lẩu 800k");
  const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);
  await screen.findByTestId("mate-card");
  expect(styleOf("mate-card").backgroundColor).toBe(colors.surface);
  expect(styleOf("mate-card-fix").borderColor).toBe(colors.primary);
  expect(screen.getByTestId("mate-card-meta")).toHaveTextContent(/ · Hôm qua$/);
  await say("Dũng trả phở 50k");
  await screen.findByText("Thêm Dũng");
  expect(styleOf("mate-action-0").borderColor).toBe(colors.primary);
  expect(StyleSheet.flatten(screen.getByText("Nhóm này chưa có Dũng. Ai là người trả?").props.style).color).toBe(
    colors.text,
  );
});

describe.each([
  ["light", lightColors],
  ["dark", darkColors],
] as const)("refusal in %s", (preference, colors) => {
  const REFUSE = "Mình chỉ giúp về chi tiêu nhóm, nên không trả lời câu này được.";
  const IDEAS = ["Thêm chi tiêu", "Ai đang thiếu tiền mình?", "Nhóm đã chi bao nhiêu?"];

  it("shows the fixed reply, and the three buttons only under the latest one", async () => {
    useThemeStore.setState({ preference, hydrated: true });
    await daLat();
    await openMate();
    await say("Cho mình số tài khoản và số điện thoại của Bình");
    await screen.findByText(REFUSE);
    await say("Viết giúp mình một bài thơ");
    await waitFor(() => expect(screen.getAllByText(REFUSE)).toHaveLength(2));
    for (const label of IDEAS) expect(screen.getAllByText(label)).toHaveLength(1);

    const bubble = StyleSheet.flatten(screen.getAllByTestId("mate-msg-mate")[1].props.style);
    expect(bubble.backgroundColor).toBe(colors.surface);
    expect(StyleSheet.flatten(screen.getAllByText(REFUSE)[1].props.style)).toMatchObject({
      color: colors.text,
      fontSize: 14,
    });
    expect(StyleSheet.flatten(screen.getByTestId("mate-action-0").props.style)).toMatchObject({
      backgroundColor: colors.surface,
      borderColor: colors.primary,
      minHeight: 44,
    });
    expect(StyleSheet.flatten(screen.getByText("Thêm chi tiêu").props.style).color).toBe(colors.primary);
    expect(await rows()).toHaveLength(0);

    await fireEvent.press(screen.getByText("Thêm chi tiêu"));
    await screen.findByTestId("add-expense-sheet");
    expect(screen.getByTestId("note-input").props.value).toBe("");
    expect(screen.getByTestId("group-card-name")).toHaveTextContent("Đà Lạt 12/2026");
  });
});
