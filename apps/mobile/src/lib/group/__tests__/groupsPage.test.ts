import type { GroupSummary, OpenBalance } from "@/db/repositories";

import { buildGroupsPage, joinNames } from "../groupsPage";

const group = (id: string, name: string, end_date: string | null = null) =>
  ({ id, name, end_date, members: [], total: 0 }) as unknown as GroupSummary;
const open = (groupId: string, name: string, balance: number): OpenBalance => ({
  groupId,
  memberId: `${groupId}-${name}`,
  name,
  balance,
  currency: "VND",
  originalBalance: balance,
  converted: true,
});
// 23/12/2026 00:30 in Vietnam, still 22/12 in UTC.
const NOW = new Date("2026-12-22T17:30:00Z");

describe("buildGroupsPage (#688)", () => {
  it("AC1: adds up what I get back and what I owe over running and finished groups", () => {
    const page = buildGroupsPage(
      [group("dl", "Đà Lạt"), group("at", "Ăn trưa"), group("pq", "Phú Quốc", "2026-08-10")],
      [
        open("dl", "Bình", -1_000_000),
        open("dl", "Chi", -500_000),
        open("dl", "An", 20_000),
        open("at", "Hà", 85_000),
        open("pq", "Bình", -50_000),
        open("deleted", "Lan", -999),
      ],
      NOW,
    );
    expect(page).toMatchObject({ receivable: 1_550_000, payable: 105_000 });
    expect(page.debtorNames).toEqual(["Bình", "Chi"]);
    expect(page.payableGroupNames).toEqual(["Đà Lạt", "Ăn trưa"]);
    expect(page.active[0]).toMatchObject({ receivable: 1_500_000, payable: 20_000 });
    expect(page.ended[0]).toMatchObject({ receivable: 50_000, payable: 0 });
  });

  it("AC2: a group is finished the day after its end date, in Vietnam time", () => {
    const page = buildGroupsPage(
      [group("a", "Hôm nay", "2026-12-23"), group("b", "Hôm qua", "2026-12-22"), group("c", "Dài hạn")],
      [],
      NOW,
    );
    expect(page.active.map((r) => r.group.id)).toEqual(["a", "c"]);
    expect(page.ended.map((r) => r.group.id)).toEqual(["b"]);
  });
});

it("#956: a USD group without a rate where I owe An still lists its name as payable", () => {
  const page = buildGroupsPage(
    [group("ny", "New York")],
    [{ ...open("ny", "An", 0), balance: 0, currency: "USD", originalBalance: 1000, converted: false }],
    NOW,
  );
  expect(page.payableGroupNames).toEqual(["New York"]);
});

it("joinNames shortens long lists", () => {
  const more = (n: number) => `${n} người khác`;
  expect(joinNames([], more)).toBe("");
  expect(joinNames(["Bình"], more)).toBe("Bình");
  expect(joinNames(["Bình", "Chi"], more)).toBe("Bình và Chi");
  expect(joinNames(["Bình", "Chi", "An", "Hà"], more)).toBe("Bình, Chi và 2 người khác");
});
