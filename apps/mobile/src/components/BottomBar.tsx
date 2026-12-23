import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { vi } from "@/i18n/vi";
import { haptics } from "@/lib/haptics";
import { useReduceMotion } from "@/lib/motion";
import { useMateLayout } from "@/stores/mateLayout";
import { fontFamily, fontSize, layout } from "@/theme";
import { brand } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import { HomeIcon, ListIcon, PlusIcon, UserIcon, UsersIcon } from "./icons";
import { PressableScale } from "./PressableScale";
import { PlusMenu } from "./PlusMenu";
import { PLUS_ROTATE_DEG } from "./plusMenuMotion";

export type BottomBarRoute = "index" | "history" | "groups" | "profile";

type TabDef = {
  route: BottomBarRoute;
  label: string;
  testID: string;
  Icon: (p: { color: string; size?: number }) => React.JSX.Element;
};

const LEFT: TabDef[] = [
  { route: "index", label: vi.bottomBar.home, testID: "bottom-tab-home", Icon: HomeIcon },
  { route: "history", label: vi.bottomBar.history, testID: "bottom-tab-history", Icon: ListIcon },
];
const RIGHT: TabDef[] = [
  { route: "groups", label: vi.bottomBar.groups, testID: "bottom-tab-groups", Icon: UsersIcon },
  { route: "profile", label: vi.bottomBar.profile, testID: "bottom-tab-profile", Icon: UserIcon },
];

type Props = {
  activeRoute: string | undefined;
  onTabPress: (route: BottomBarRoute) => void;
};

export function BottomBar({ activeRoute, onTabPress }: Props) {
  const { colors } = useTheme();
  const reduce = useReduceMotion();
  const [open, setOpen] = useState(false);
  const rotation = useSharedValue(0);

  // Mate is drawn above the bar, so it has to step aside while the menu is open (#678).
  useEffect(() => {
    if (!open) return;
    useMateLayout.getState().setPlusMenuOpen(true);
    return () => useMateLayout.getState().setPlusMenuOpen(false);
  }, [open]);

  const toggle = () => {
    const next = !open;
    if (next) haptics.light();
    rotation.set(reduce ? (next ? PLUS_ROTATE_DEG : 0) : withSpring(next ? PLUS_ROTATE_DEG : 0));
    setOpen(next);
  };
  const close = () => {
    rotation.set(reduce ? 0 : withSpring(0));
    setOpen(false);
  };
  const plusStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }));

  const renderTab = (t: TabDef) => {
    const active = activeRoute === t.route;
    const color = active ? colors.primary : colors.textMuted;
    return (
      <PressableScale
        key={t.route}
        testID={t.testID}
        accessibilityRole="button"
        accessibilityLabel={t.label}
        accessibilityState={{ selected: active }}
        onPress={() => onTabPress(t.route)}
        style={styles.tab}
      >
        <t.Icon color={color} />
        <Text style={[styles.label, { color, fontFamily: active ? fontFamily.semibold : fontFamily.medium }]}>
          {t.label}
        </Text>
      </PressableScale>
    );
  };

  return (
    <View style={styles.wrap}>
      <PlusMenu open={open} onClose={close} reduceMotion={reduce} />
      <View
        testID="bottom-bar"
        style={[styles.bar, { backgroundColor: colors.surface, borderTopColor: colors.border }]}
      >
        {LEFT.map(renderTab)}
        <PressableScale
          testID="bottom-bar-plus"
          accessibilityRole="button"
          accessibilityLabel={open ? vi.bottomBar.close : vi.bottomBar.plus}
          accessibilityState={{ expanded: open }}
          onPress={toggle}
          style={styles.plus}
        >
          <Svg width={layout.qrButtonSize} height={layout.qrButtonSize} style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="plusGradient" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={brand.gradient.from} />
                <Stop offset="1" stopColor={brand.gradient.to} />
              </LinearGradient>
            </Defs>
            <Rect
              width={layout.qrButtonSize}
              height={layout.qrButtonSize}
              rx={layout.qrButtonSize / 2}
              fill="url(#plusGradient)"
            />
          </Svg>
          <Animated.View testID="bottom-bar-plus-icon" style={plusStyle}>
            <PlusIcon color={colors.onPrimary} size={30} />
          </Animated.View>
        </PressableScale>
        {RIGHT.map(renderTab)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: layout.tabBarHeight },
  bar: {
    height: layout.tabBarHeight,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-around",
    paddingTop: 8,
    paddingHorizontal: 8,
    borderTopWidth: 1,
    zIndex: 1,
  },
  tab: { width: 68, minHeight: 44, alignItems: "center", gap: 4 },
  label: { fontSize: fontSize.tab },
  plus: {
    width: layout.qrButtonSize,
    height: layout.qrButtonSize,
    marginTop: -26,
    borderRadius: layout.qrButtonSize / 2,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#2D64C8",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.32,
    shadowRadius: 16,
    elevation: 8,
  },
});
