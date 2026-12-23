import { ScrollView } from "react-native";
import { act, render, screen } from "@testing-library/react-native";

import { useMate, type MateMessageKind } from "@/stores/mate";

import { MatePopup } from "../MatePopup";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/db/RepositoriesProvider", () => ({
  useRepositories: () => ({ profile: { getProfile: async () => ({ display_name: "Hoàng" }) } }),
}));
jest.mock("@/lib/network/useIsOnline", () => ({ useIsOnline: () => true }));
jest.mock("@/lib/motion", () => ({ ...jest.requireActual("@/lib/motion"), useReduceMotion: () => true }));
jest.mock("../MateRobot", () => ({ MateRobot: () => null }));

type Node = ReturnType<typeof screen.getByTestId>;
type Methods = Record<"scrollTo" | "scrollToEnd", (o: { y: number }) => void>;

/** The room for the list on a 320 × 640 phone with the keyboard closed. */
const VIEWPORT = 353;
const PADDING = 14;
const GAP = 12;
/** Row heights in px: short sentences, then an expense card, an answer with one row and one with two rows and a button. */
const HEIGHTS: Record<string, number> = {
  "Trả lẩu": 40,
  "Thẻ lẩu": 174,
  "Chi?": 40,
  "Đã chi": 113,
  "Nợ?": 40,
  "Còn nợ": 206,
};

const textOf = (n: Node | string): string => (typeof n === "string" ? n : n.children.map(textOf).join(""));

/** Stands in for the native scroll view: it lays the rows out and reports the sizes in the order React Native does. */
function nativeList() {
  let contentHeight = 0;
  let y = 0;
  const seen = new Map<Node, string>();
  const clamp = (to: number) => Math.min(Math.max(0, to), Math.max(0, contentHeight - VIEWPORT));
  const methods = ScrollView.prototype as unknown as Methods;
  jest.spyOn(methods, "scrollTo").mockImplementation((o) => void (y = clamp(o.y)));
  jest.spyOn(methods, "scrollToEnd").mockImplementation(() => void (y = clamp(contentHeight)));

  const layOut = async (): Promise<boolean> => {
    const list = screen.getByTestId("mate-list");
    const rows = (list.children[0] as Node).children as Node[];
    let top = PADDING;
    const frames = rows.map((row) => {
      const height = HEIGHTS[textOf(row)] ?? 20; // the typing dots, or the space of a row that is not rendered yet
      const frame = { row, layout: { x: 0, y: top, width: 288, height } };
      top += height + GAP;
      return frame;
    });
    const height = Math.max(top - GAP + PADDING, VIEWPORT);
    const resized = height !== contentHeight;
    contentHeight = height;
    y = clamp(y);
    // The content reports its size before the rows inside it report theirs.
    if (resized) await act(async () => list.props.onContentSizeChange(288, height));
    for (const { row, layout } of frames) {
      if (!row.props.onLayout || seen.get(row) === JSON.stringify(layout)) continue;
      seen.set(row, JSON.stringify(layout));
      await act(async () => row.props.onLayout({ nativeEvent: { layout } }));
    }
    return resized;
  };
  return {
    /** Lays out until nothing changes. The list renders a new row up to 50 ms after it was added. */
    settle: async () => {
      let resized = true;
      while (resized) {
        await layOut();
        await act(async () => await new Promise((r) => setTimeout(r, 70)));
        resized = await layOut();
      }
      await act(async () => await new Promise((r) => setTimeout(r, 30)));
    },
    /** How many px of the end of the content are below the visible part. */
    hidden: () => contentHeight - VIEWPORT - y,
    scrolls: () => contentHeight > VIEWPORT,
  };
}

beforeEach(() => useMate.getState().reset());
afterEach(() => jest.restoreAllMocks());

describe("MatePopup scroll (#697)", () => {
  it("shows the end of the newest message after every sentence and every answer, also of a tall card", async () => {
    const native = nativeList();
    useMate.setState({ open: true });
    await render(<MatePopup />);
    const layout = { x: 0, y: 0, width: 320, height: VIEWPORT };
    await act(async () => screen.getByTestId("mate-list").props.onLayout({ nativeEvent: { layout } }));

    let id = 1;
    for (const [i, text] of Object.keys(HEIGHTS).entries()) {
      const kind: MateMessageKind = i % 2 === 0 ? "user" : "mate";
      const status = kind === "user" ? "processing" : "idle";
      await act(async () => useMate.setState((s) => ({ status, messages: [...s.messages, { id: id++, kind, text }] })));
      await native.settle();
      expect(screen.getByText(text)).toBeTruthy();
      expect([text, native.hidden()]).toEqual([text, 0]);
    }
    expect(native.scrolls()).toBe(true);
  });
});
