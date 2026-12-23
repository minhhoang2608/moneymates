import { createContext, useContext, type ReactNode } from "react";
import { act, render } from "@testing-library/react-native";
import { View } from "react-native";

import { useMateFooter, useMateLayout } from "../mateLayout";

// A screen is focused when its Focus context says so; this mimics useFocusEffect for stack screens.
const mockFocus = createContext(true);
jest.mock("expo-router", () => ({
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    const focused = require("react").useContext(mockFocus);
    useEffect(() => (focused ? cb() : undefined), [focused, cb]);
  },
}));

function Page({ height, focused, id }: { height: number; focused: boolean; id: string }) {
  return (
    <mockFocus.Provider value={focused}>
      <Footer height={height} id={id} />
    </mockFocus.Provider>
  );
}
function Footer({ height, id }: { height: number; id: string }) {
  const onLayout = useMateFooter();
  useContext(mockFocus);
  return <View testID={id} onLayout={onLayout} {...({ __h: height } as object)} />;
}
function Stack({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

const layoutOf = (height: number) => ({ nativeEvent: { layout: { height } } }) as never;
const offset = () => useMateLayout.getState().footerOffset;

describe("useMateFooter", () => {
  it("restores the detail offset after detail → summary → back, and clears it with no footer on top", async () => {
    const view = await render(
      <Stack>
        <Page id="detail" height={80} focused />
      </Stack>,
    );
    await act(async () => view.getByTestId("detail").props.onLayout(layoutOf(80)));
    expect(offset()).toBe(80);

    // push summary: detail stays mounted but blurs
    await view.rerender(
      <Stack>
        <Page id="detail" height={80} focused={false} />
        <Page id="summary" height={64} focused />
      </Stack>,
    );
    expect(offset()).toBe(0);
    await act(async () => view.getByTestId("summary").props.onLayout(layoutOf(64)));
    expect(offset()).toBe(64);

    // back: summary unmounts, detail regains focus and re-applies its stored height
    await view.rerender(
      <Stack>
        <Page id="detail" height={80} focused />
      </Stack>,
    );
    expect(offset()).toBe(80);

    // push a page without a footer: the stale offset must not remain
    await view.rerender(
      <Stack>
        <Page id="detail" height={80} focused={false} />
      </Stack>,
    );
    expect(offset()).toBe(0);
  });
});
