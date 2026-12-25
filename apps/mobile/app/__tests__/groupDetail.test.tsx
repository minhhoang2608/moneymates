import { Keyboard, StyleSheet } from "react-native";
import * as safeArea from "react-native-safe-area-context";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { act } from "react";
import { fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

import { createGroupExpenseRepository, createGroupRepository, createProfileRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { vi } from "@/i18n/vi";
import { catId } from "@/testing/repoTestUtils";
import { pastels } from "@/theme/tokens";
import { useThemeStore } from "@/stores/theme";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GDETAIL_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GDETAIL_TEST_DB__: object;
}

let file: string;
beforeEach(() => {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-gdetail-")), "test.db");
  global.__GDETAIL_TEST_DB__ = openTestDb(file).db;
});
afterEach(() => jest.restoreAllMocks());

const d = () => openTestDb(file).db as unknown as AnyDb;
const groupsRepo = () => createGroupRepository(d());

async function setup() {
  await createProfileRepository(d()).setDisplayName("Hoàng");
  const g = await groupsRepo().createGroup({ name: "Đà Lạt", members: ["An"] });
  return { g, me: g.members[0].id, an: g.members[1].id };
}
async function open(id: string) {
  await renderRouter("./app", { initialUrl: `/group/${id}` });
  await screen.findByTestId("screen-group-detail");
}

describe("Chi tiết nhóm", () => {
  afterEach(() => jest.restoreAllMocks());

  it("keeps the header below the status bar", async () => {
    jest.spyOn(safeArea, "useSafeAreaInsets").mockReturnValue({ top: 30, bottom: 0, left: 0, right: 0 });
    const { g } = await setup();
    await open(g.id);
    expect(screen.getByTestId("screen-header")).toHaveStyle({ paddingTop: 30, height: 94 });
  });

  it("AC1: empty group shows 0đ, empty text and summary, with no add-expense footer", async () => {
    const { g } = await setup();
    await open(g.id);
    await waitFor(() => expect(screen.getByTestId("group-total").props.children).toBe("0đ"));
    expect(screen.getByText(vi.groupDetail.empty)).toBeTruthy();
    expect(screen.queryByTestId("group-add-expense")).toBeNull();
    expect(screen.queryByTestId("group-hint")).toBeNull();
  });

  it("AC1: summary button navigates to /group/summary", async () => {
    const { g } = await setup();
    await open(g.id);
    await fireEvent.press(await screen.findByTestId("group-summary"));
    await screen.findByTestId("screen-group-summary");
    expect(screen).toHavePathname("/group/summary");
    expect(screen).toHaveSearchParams({ id: g.id });
  });

  it("edit navigates to /group/edit?id=", async () => {
    const { g } = await setup();
    await open(g.id);
    await fireEvent.press(await screen.findByTestId("group-edit"));
    await screen.findByTestId("screen-group-edit");
    expect(screen).toHavePathname("/group/edit");
    expect(screen).toHaveSearchParams({ id: g.id });
  });

  it("AC2: total and listed expenses", async () => {
    const { g, me, an } = await setup();
    const exp = createGroupExpenseRepository(d());
    await exp.createGroupExpense({
      groupId: g.id,
      amount: 150000,
      payerMemberId: me,
      splitMode: "equal",
      shares: [{ memberId: me }, { memberId: an }],
      occurredAt: "2026-11-20T08:00:00Z",
      note: "Khách sạn",
    });
    await exp.createGroupExpense({
      groupId: g.id,
      amount: 250000,
      payerMemberId: an,
      splitMode: "equal",
      shares: [{ memberId: me }, { memberId: an }],
      occurredAt: "2026-11-21T08:00:00Z",
      note: "Lẩu",
    });
    await open(g.id);
    await waitFor(() => expect(screen.getByTestId("group-total").props.children).toBe("400.000đ"));
    expect(screen.getByText("Khách sạn")).toBeTruthy();
    expect(screen.getByText("Lẩu")).toBeTruthy();
    expect(screen.getByText("Tôi trả · chia đều 2")).toBeTruthy();
    expect(screen.getByText("An trả · chia đều 2")).toBeTruthy();
    expect(screen.queryByText(vi.groupDetail.empty)).toBeNull();
  });

  it("#822: E2E data – search and An chip both keep Di chuyển", async () => {
    const { g, me, an } = await setup();
    const exp = createGroupExpenseRepository(d());
    const add = (amount: number, payerMemberId: string, categoryId: string) =>
      exp.createGroupExpense({
        groupId: g.id,
        amount,
        payerMemberId,
        splitMode: "equal",
        shares: [{ memberId: me }, { memberId: an }],
        occurredAt: "2026-11-20T08:00:00Z",
        note: "",
        categoryId: catId(categoryId),
      });
    await add(3000, me, "Ăn uống");
    await add(6000, an, "Di chuyển");
    await open(g.id);
    await screen.findByText("Ăn uống");
    await fireEvent.changeText(screen.getByTestId("group-search"), "di chuyển");
    await waitFor(() => expect(screen.queryByText("Ăn uống")).toBeNull());
    expect(screen.getByText("Di chuyển")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("group-search"), "");
    await screen.findByText("Ăn uống");
    await fireEvent.press(screen.getByTestId(`group-chip-${an}`));
    await waitFor(() => expect(screen.queryByText("Ăn uống")).toBeNull());
    expect(screen.getByText("Di chuyển")).toBeTruthy();
    expect(screen.getByText("An đã chi")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("group-chip-all"));
    await screen.findByText("Ăn uống");
    expect(screen.getByText("Di chuyển")).toBeTruthy();
  });

  it("#851 AC3: Tìm closes the keyboard and keeps the filtered results", async () => {
    const { g, me } = await setup();
    const exp = createGroupExpenseRepository(d());
    for (const note of ["Khách sạn", "Lẩu"])
      await exp.createGroupExpense({
        groupId: g.id,
        amount: 1000,
        payerMemberId: me,
        splitMode: "equal",
        shares: [{ memberId: me }],
        occurredAt: "2026-11-20T08:00:00Z",
        note,
      });
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    await open(g.id);
    await screen.findByText("Lẩu");
    const input = screen.getByTestId("group-search");
    expect(input.props.returnKeyType).toBe("search");
    expect(input.props.submitBehavior).toBe("blurAndSubmit");
    await fireEvent.changeText(input, "khách");
    await waitFor(() => expect(screen.queryByText("Lẩu")).toBeNull());
    await fireEvent(input, "submitEditing");
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Khách sạn")).toBeTruthy();
  });

  describe("#710 summary, search and payer chips", () => {
    async function seed() {
      const t = await setup();
      const exp = createGroupExpenseRepository(d());
      const add = (amount: number, payerMemberId: string, note: string, occurredAt: string) =>
        exp.createGroupExpense({
          groupId: t.g.id,
          amount,
          payerMemberId,
          splitMode: "equal",
          shares: [{ memberId: t.me }, { memberId: t.an }],
          occurredAt,
          note,
        });
      await add(200000, t.me, "Khách sạn", "2026-11-20T08:00:00Z");
      await add(100000, t.an, "Lẩu", "2026-11-21T08:00:00Z");
      return t;
    }

    it("AC1: Còn được nhận equals Còn phải thu of Tổng kết", async () => {
      const { g } = await seed();
      await open(g.id);
      await waitFor(() => expect(screen.getByTestId("group-to-collect").props.children).toBe("50.000đ"));
      await fireEvent.press(screen.getByTestId("group-summary"));
      const remaining = await screen.findByTestId("summary-remaining");
      expect(remaining.props.children).toBe("50.000đ");
    });

    it("AC1: is 0đ for a group with nothing to collect", async () => {
      const { g } = await setup();
      await open(g.id);
      await waitFor(() => expect(screen.getByTestId("group-to-collect").props.children).toBe("0đ"));
    });

    it("AC2: chips show counts and payer totals; chip and search narrow the list together", async () => {
      const { g, an } = await seed();
      await open(g.id);
      await screen.findByText("Khách sạn");
      expect(screen.getByText(vi.groupDetail.count(2))).toBeTruthy();
      expect(screen.getByText(vi.groupDetail.paidByMe)).toBeTruthy();
      expect(screen.getByText(vi.groupDetail.paidBy("An"))).toBeTruthy();
      expect(screen.getAllByText("200.000đ").length).toBeGreaterThan(1); // the row and the "Tôi đã chi" chip

      await fireEvent.press(screen.getByTestId(`group-chip-${an}`));
      await waitFor(() => expect(screen.queryByText("Khách sạn")).toBeNull());
      expect(screen.getByText("Lẩu")).toBeTruthy();

      await fireEvent.press(screen.getByTestId("group-chip-all"));
      await screen.findByText("Khách sạn");

      await fireEvent.changeText(screen.getByTestId("group-search"), "KHÁCH");
      await waitFor(() => expect(screen.queryByText("Lẩu")).toBeNull());
      await fireEvent.press(screen.getByTestId(`group-chip-${an}`));
      expect(await screen.findByText(vi.groupDetail.noMatch)).toBeTruthy();

      await fireEvent.press(screen.getByTestId("group-chip-all"));
      await screen.findByText("Khách sạn");
      expect(screen.queryByText("Lẩu")).toBeNull();
      await fireEvent.changeText(screen.getByTestId("group-search"), "");
      await screen.findByText("Lẩu");
    });

    describe.each(["light", "dark"] as const)("AC3 in %s", (scheme) => {
      it("uses the blue pastel card, pencil icon, hint, and keeps a way to delete", async () => {
        const { g } = await seed();
        await open(g.id);
        await act(async () => useThemeStore.getState().setPreference(scheme));
        await screen.findByText("Khách sạn");
        expect(screen.getByTestId("group-summary-card")).toHaveStyle({ backgroundColor: pastels[scheme].blue.bg });
        expect(within(screen.getByTestId("group-edit")).queryByText(vi.detail.edit)).toBeNull();
        expect(screen.getByTestId("group-edit")).toBeTruthy();
        expect(screen.getByText(vi.groupDetail.hint)).toBeTruthy();
        expect(screen.queryByTestId("group-add-expense")).toBeNull();
        await fireEvent.press(screen.getByTestId("group-delete"));
        expect(await screen.findByText(vi.groupDetail.deleteTitle)).toBeTruthy();
      });
    });
  });

  describe("#549 swipe actions", () => {
    async function seed() {
      const { g, me, an } = await setup();
      const e = await createGroupExpenseRepository(d()).createGroupExpense({
        groupId: g.id,
        amount: 120000,
        payerMemberId: me,
        splitMode: "equal",
        shares: [{ memberId: me }, { memberId: an }],
        occurredAt: "2026-11-20T08:00:00Z",
        note: "Cà phê",
      });
      await open(g.id);
      await screen.findByText("Cà phê");
      return { g, e };
    }

    it("AC1: Sửa opens the edit form for the expense", async () => {
      const { e } = await seed();
      await fireEvent.press(screen.getByTestId(`group-expense-edit-${e.id}`));
      expect(screen).toHavePathname("/transaction/new");
      expect(screen).toHaveSearchParams({ transactionId: e.id });
    });

    it("AC2: Huỷ keeps the expense; Xoá removes it, updates the total; Hoàn tác restores it", async () => {
      const { g, e } = await seed();
      await fireEvent.press(screen.getByTestId(`group-expense-delete-${e.id}`));
      expect(await screen.findByText("Xoá khoản chi này?")).toBeTruthy();
      expect(screen.getByTestId("expense-delete-popup-amount").props.children).toBe("120.000đ");
      expect(screen.getByText(`${g.name} · Tôi trả`)).toBeTruthy(); // #663
      await fireEvent.press(screen.getByTestId("expense-delete-popup-cancel"));
      await waitFor(() => expect(screen.queryByText("Xoá khoản chi này?")).toBeNull());
      expect(screen.getByText("Cà phê")).toBeTruthy();

      await fireEvent.press(screen.getByTestId(`group-expense-delete-${e.id}`));
      await fireEvent.press(await screen.findByTestId("expense-delete-popup-confirm"));
      await waitFor(() => expect(screen.queryByText("Cà phê")).toBeNull());
      expect(screen.getByTestId("group-total").props.children).toBe("0đ");
      expect(await createGroupExpenseRepository(d()).listGroupExpenses(g.id)).toHaveLength(0);

      await fireEvent.press(await screen.findByTestId("app-toast-action"));
      await screen.findByText("Cà phê");
      await waitFor(() => expect(screen.getByTestId("group-total").props.children).toBe("120.000đ"));
    });
  });

  it("AC1: delete opens a popup naming the group", async () => {
    const { g } = await setup();
    await open(g.id);
    await fireEvent.press(await screen.findByTestId("group-delete"));
    expect(await screen.findByText(vi.groupDetail.deleteTitle)).toBeTruthy();
    expect(screen.getAllByText(g.name).length).toBeGreaterThan(0);
    expect(screen.getByText(vi.groupDetail.deleteMessage)).toBeTruthy();
  });

  it("AC2: cancel keeps the group", async () => {
    const { g } = await setup();
    await open(g.id);
    await fireEvent.press(await screen.findByTestId("group-delete"));
    await fireEvent.press(await screen.findByTestId("group-delete-popup-cancel"));
    expect(await groupsRepo().listGroups()).toHaveLength(1);
    expect(await groupsRepo().getGroup(g.id)).not.toBeNull();
    expect(screen.getByTestId("screen-group-detail")).toBeTruthy();
  });

  it("AC3: confirming soft-deletes the group and returns to the list", async () => {
    const { g } = await setup();
    await renderRouter("./app", { initialUrl: "/groups" });
    await fireEvent.press(await screen.findByTestId(`group-card-${g.id}`));
    await screen.findByTestId("screen-group-detail");
    await fireEvent.press(await screen.findByTestId("group-delete"));
    await fireEvent.press(await screen.findByTestId("group-delete-popup-confirm"));
    await screen.findByTestId("screen-groups");
    expect(await groupsRepo().listGroups()).toHaveLength(0);
    expect(await screen.findByText(vi.groups.emptyTitle)).toBeTruthy();
  });

  it("#760: cancelling the delete popup never navigates", async () => {
    const { g } = await setup();
    await open(g.id);
    await fireEvent.press(await screen.findByTestId("group-delete"));
    await fireEvent.press(await screen.findByTestId("group-delete-popup-cancel"));
    await waitFor(() => expect(screen.queryByTestId("group-delete-popup-cancel")).toBeNull());
    expect(screen.getByTestId("screen-group-detail")).toBeTruthy();
    expect(screen).toHavePathname(`/group/${g.id}`);
  });

  it("#760: leaves the screen only after the delete popup has hidden", async () => {
    const { g } = await setup();
    await renderRouter("./app", { initialUrl: "/groups" });
    await fireEvent.press(await screen.findByTestId(`group-card-${g.id}`));
    await screen.findByTestId("screen-group-detail");
    await fireEvent.press(await screen.findByTestId("group-delete"));
    await fireEvent.press(await screen.findByTestId("group-delete-popup-confirm"));
    // Same tick as the confirm: the detail screen is still there (back() waits for onHidden).
    expect(screen.queryByTestId("screen-groups")).toBeNull();
    await screen.findByTestId("screen-groups");
  });
});

describe("Chi tiết nhóm in a USD group (#874)", () => {
  it("AC1: total, Cần thu and expense rows show USD; a VND group is unchanged", async () => {
    await createProfileRepository(d()).setDisplayName("Hoàng");
    const g = await groupsRepo().createGroup({ name: "New York", currency: "USD", members: ["An"] });
    const [me, an] = g.members.map((m) => m.id);
    await createGroupExpenseRepository(d()).createGroupExpense({
      groupId: g.id,
      amount: 1250,
      payerMemberId: me,
      splitMode: "equal",
      shares: [{ memberId: me }, { memberId: an }],
      occurredAt: "2026-11-20T08:00:00Z",
      note: "Dinner",
    });
    await open(g.id);
    await waitFor(() => expect(screen.getByTestId("group-total").props.children).toBe("12,50 USD"));
    expect(screen.getByTestId("group-to-collect").props.children).toBe("6,25 USD");
    expect(within(screen.getByTestId("group-expenses")).getAllByText("12,50 USD").length).toBeGreaterThan(0);
    expect(screen.queryByText(/\d\.\d{3}đ/)).toBeNull();
  });
});

describe("Chi tiết nhóm shows VND next to a foreign amount (#878)", () => {
  async function seed(rate: number | null) {
    await createProfileRepository(d()).setDisplayName("Hoàng");
    const g = await groupsRepo().createGroup({
      name: "New York",
      currency: "USD",
      members: ["An"],
      exchange_rate: rate,
    });
    const [me, an] = g.members.map((m) => m.id);
    const e = await createGroupExpenseRepository(d()).createGroupExpense({
      groupId: g.id,
      amount: 3550,
      payerMemberId: me,
      splitMode: "equal",
      shares: [{ memberId: me }, { memberId: an }],
      occurredAt: "2026-11-20T08:00:00Z",
      note: "Dinner",
    });
    return { g, e };
  }

  it("AC1/AC2: rows and total show ≈ VND, the rate appears once", async () => {
    const { g, e } = await seed(260_000_000);
    await open(g.id);
    await waitFor(() => expect(screen.getByTestId("group-total").props.children).toBe("35,50 USD"));
    expect(screen.getByTestId("group-total-vnd").props.children).toBe("≈ 923.000đ");
    expect(screen.getByTestId(`group-expense-amount-${e.id}-vnd`).props.children).toBe("≈ 923.000đ");
    expect(screen.getAllByText("1 USD = 26.000đ")).toHaveLength(1);
  });

  it("AC3: no rate means no ≈ and no rate line", async () => {
    const { g } = await seed(null);
    await open(g.id);
    await waitFor(() => expect(screen.getByTestId("group-total").props.children).toBe("35,50 USD"));
    expect(screen.queryByText(/≈/)).toBeNull();
    expect(screen.queryByTestId("group-rate")).toBeNull();
  });

  it("AC4: a changed rate changes the VND lines when the screen is opened again", async () => {
    const { g, e } = await seed(260_000_000);
    await open(g.id);
    await waitFor(() => expect(screen.getByTestId(`group-expense-amount-${e.id}-vnd`)).toBeTruthy());
    await groupsRepo().updateGroup(g.id, { exchange_rate: 250_000_000 });
    await open(g.id);
    await waitFor(() =>
      expect(screen.getByTestId(`group-expense-amount-${e.id}-vnd`).props.children).toBe("≈ 887.500đ"),
    );
    expect(screen.getByTestId("group-total-vnd").props.children).toBe("≈ 887.500đ");
  });
});

describe("Chi tiết nhóm #1049 swipe row clipping", () => {
  async function seed() {
    const { g, me, an } = await setup();
    const e = await createGroupExpenseRepository(d()).createGroupExpense({
      groupId: g.id,
      amount: 120000,
      payerMemberId: me,
      splitMode: "equal",
      shares: [{ memberId: me }, { memberId: an }],
      occurredAt: "2026-11-20T08:00:00Z",
      note: "Cà phê",
    });
    await open(g.id);
    await screen.findByText("Cà phê");
    return e;
  }

  describe.each([
    ["light", "#FFFFFF"],
    ["dark", "#1A2436"],
  ] as const)("in %s", (scheme, surface) => {
    it("AC1: the card clips the sliding row and has no side padding", async () => {
      const e = await seed();
      await act(async () => useThemeStore.getState().setPreference(scheme));
      const card = StyleSheet.flatten(screen.getByTestId(`group-expense-card-${e.id}`).props.style);
      expect(card.overflow).toBe("hidden");
      expect(card.paddingHorizontal).toBeUndefined();
      expect(card.backgroundColor).toBe(surface);
    });
  });

  it("AC2: the 16px padding is inside the swipe front, around the amount", async () => {
    const e = await seed();
    const content = screen.getByTestId(`group-expense-content-${e.id}`);
    expect(StyleSheet.flatten(content.props.style).paddingHorizontal).toBe(16);
    expect(within(content).getByTestId(`group-expense-amount-${e.id}`)).toBeTruthy();
  });
});
