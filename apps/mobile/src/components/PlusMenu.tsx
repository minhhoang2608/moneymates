import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { BackHandler, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";

import { vi } from "@/i18n/vi";
import { haptics } from "@/lib/haptics";
import { useReduceMotion } from "@/lib/motion";
import { ensurePermission } from "@/lib/permissions";
import { fontFamily, fontSize, layout } from "@/theme";
import { scrim } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import { PressableScale } from "./PressableScale";
import { MicIcon, CameraIcon, PencilIcon, QrIcon } from "./icons";
import { ARC_ITEMS, arcDelay, groupIdFromPath, type ArcItem } from "./plusMenuMotion";

const ICONS = { manual: PencilIcon, voice: MicIcon, bill: CameraIcon, scan: QrIcon } as const;
const SPRING = { damping: 14, stiffness: 180, mass: 0.8 };
const ITEM_WIDTH = 80;
const ITEM_HEIGHT = 82;

type Props = {
  open: boolean;
  onClose: () => void;
  /** Overrides the system setting (tests). */
  reduceMotion?: boolean;
};

export function PlusMenu({ open, onClose, reduceMotion }: Props) {
  const system = useReduceMotion();
  const reduce = reduceMotion ?? system;
  const dim = useSharedValue(0);
  const { height } = useWindowDimensions();

  useEffect(() => {
    dim.set(reduce ? (open ? 1 : 0) : withTiming(open ? 1 : 0, { duration: 180 }));
  }, [open, reduce, dim]);

  // Android Back closes the open menu (same path as × and the dim tap); no listener while closed.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, [open]);

  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));

  return (
    <View style={[styles.layer, { height }]} pointerEvents={open ? "auto" : "none"} testID="plus-menu">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: scrim }, dimStyle]}>
        {/* bare-pressable-ok: full-screen dim backdrop, nothing to scale */}
        <Pressable
          testID="plus-menu-dim"
          accessibilityRole="button"
          accessibilityLabel={vi.bottomBar.close}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      {ARC_ITEMS.map((item, i) => (
        <ArcButton key={item.key} item={item} index={i} open={open} reduce={reduce} onClose={onClose} />
      ))}
    </View>
  );
}

function ArcButton({
  item,
  index,
  open,
  reduce,
  onClose,
}: {
  item: ArcItem;
  index: number;
  open: boolean;
  reduce: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { pastels } = useTheme();
  const busy = useRef(false);
  const p = useSharedValue(0);
  const tint = pastels[item.tint];
  const Icon = ICONS[item.key];

  useEffect(() => {
    const target = open ? 1 : 0;
    if (reduce) p.set(target);
    else
      p.set(withDelay(arcDelay(index, reduce), open ? withSpring(target, SPRING) : withTiming(0, { duration: 120 })));
  }, [open, reduce, index, p]);

  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, p.value),
    transform: [
      { translateX: -item.x * (1 - p.value) },
      { translateY: item.rise * (1 - p.value) },
      { scale: 0.2 + 0.8 * p.value },
    ],
  }));

  const onPress = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      haptics.light();
      onClose();
      if (item.key === "scan") await ensurePermission("camera");
      // Opened on a group's page, the expense lands in that group.
      const groupId = item.key === "scan" ? null : groupIdFromPath(pathname);
      const params = { ...(item.mode ? { mode: item.mode } : {}), ...(groupId ? { groupId } : {}) };
      router.push({ pathname: item.route, params });
    } finally {
      busy.current = false;
    }
  };

  return (
    <Animated.View
      pointerEvents={open ? "auto" : "none"}
      style={[
        styles.item,
        // Circle centre sits `rise` above the "+" centre, which is 12px above the bar's bottom edge minus bar height.
        { bottom: layout.tabBarHeight - 12 + item.rise - 30 - (ITEM_HEIGHT - 60), marginLeft: item.x - ITEM_WIDTH / 2 },
        style,
      ]}
    >
      <PressableScale
        testID={`plus-menu-${item.key}`}
        accessibilityRole="button"
        accessibilityLabel={vi.plusMenu[item.key]}
        onPress={onPress}
        style={styles.pressable}
      >
        <View style={[styles.circle, { backgroundColor: tint.bg }]}>
          <Icon color={tint.fg} size={26} />
        </View>
        <Text style={styles.label}>{vi.plusMenu[item.key]}</Text>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute", left: 0, right: 0, bottom: 0 },
  item: { position: "absolute", left: "50%", width: ITEM_WIDTH, height: ITEM_HEIGHT },
  pressable: { alignItems: "center", gap: 4 },
  circle: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center" },
  label: { color: "#FFFFFF", fontSize: fontSize.secondary, fontFamily: fontFamily.semibold },
});
