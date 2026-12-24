import { StyleSheet, View } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { GradientFill } from "@/components/GradientButton";

jest.mock("react-native-svg", () => {
  const React = require("react");
  const { View } = require("react-native");
  const box = (props: { children?: React.ReactNode }) => <View {...props} />;
  return {
    __esModule: true,
    default: (props: object) => <View testID="svg-root" {...props} />,
    Defs: box,
    LinearGradient: box,
    Rect: box,
    Stop: box,
  };
});

describe("GradientFill in a padded container", () => {
  beforeEach(async () => {
    await render(
      <View testID="parent" style={{ padding: 14, paddingTop: 12 }}>
        <GradientFill testID="g" />
      </View>,
    );
  });

  it("is an absolute-fill host that is a direct child of the padded parent, with no padding or margin", () => {
    const host = screen.getByTestId("g");
    expect(host.parent).toBe(screen.getByTestId("parent"));
    const style = StyleSheet.flatten(host.props.style);
    expect(style).toMatchObject({ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 });
    expect(style.padding).toBeUndefined();
    expect(style.margin).toBeUndefined();
  });

  it("sizes the Svg to 100% of the unpadded host without positioning it itself", () => {
    const svg = screen.getByTestId("svg-root");
    expect(svg.parent).toBe(screen.getByTestId("g"));
    expect(svg.props.width).toBe("100%");
    expect(svg.props.height).toBe("100%");
    expect(StyleSheet.flatten(svg.props.style)?.position).toBeUndefined();
  });

  it("lets taps through to the content", () => {
    expect(screen.getByTestId("g").props.pointerEvents).toBe("none");
  });
});

describe("GradientFill sizing", () => {
  const layout = (w: number, h: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: w, height: h } } });

  it("follows the host size when it grows and shrinks", async () => {
    await render(<GradientFill testID="g" />);
    const svg = () => screen.getByTestId("svg-root");
    await fireEvent(screen.getByTestId("g"), "layout", layout(300, 120));
    expect(svg().props.width).toBe(300);
    expect(svg().props.height).toBe(120);
    await fireEvent(screen.getByTestId("g"), "layout", layout(300, 260));
    expect(svg().props.height).toBe(260);
    await fireEvent(screen.getByTestId("g"), "layout", layout(300, 80));
    expect(svg().props.height).toBe(80);
  });

  it("keeps the same state object for an unchanged size", async () => {
    await render(<GradientFill testID="g" />);
    await fireEvent(screen.getByTestId("g"), "layout", layout(300, 120));
    await fireEvent(screen.getByTestId("g"), "layout", layout(300.2, 120.3));
    expect(screen.getByTestId("svg-root").props.width).toBe(300);
  });
});
