import { CameraView } from "expo-camera";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "@/api/errors";
import { useAiAvailable, useCheckingFeatures } from "@/api/features";
import { parseBill } from "@/api/parseBill";
import { GradientButton } from "@/components/GradientButton";
import { FlashIcon, ImageIcon } from "@/components/icons";
import { MateRobot } from "@/components/mate/MateRobot";
import { PressableScale } from "@/components/PressableScale";
import { ScanFrame } from "@/components/scanner/ScanFrame";
import { useEntryOptions } from "@/components/useEntryOptions";
import { useRepositories } from "@/db/RepositoriesProvider";
import type { CategoryRow } from "@/db/repositories";
import { isE2E } from "@/e2e/isE2E";
import { vi } from "@/i18n/vi";
import { billErrorMessage } from "@/lib/bill/billResult";
import { BILL_PRIVACY_KEY } from "@/lib/bill/constants";
import { compressBill, getBillImageSource } from "@/lib/bill/imageSource";
import { haptics } from "@/lib/haptics";
import type { Currency } from "@/lib/currency";
import { groupCurrencyQuestion } from "@/lib/money/currencyQuestion";
import { useReduceMotion } from "@/lib/motion";
import { getPermissionInfo, openAppSettings, requestPermissionInfo, type PermissionInfo } from "@/lib/permissions";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { fontFamily, fontSize } from "@/theme";
import { camera } from "@/theme/tokens";

const t = vi.addExpense.bill;
const FRAME_WIDTH = 270;
const FRAME_HEIGHT = 370;
/** What the sheet needs around the frame, so a small phone gets a smaller frame and the shutter stays visible. */
const AROUND_FRAME = 400;
const SHEET_SHARE = 0.92;
const FRAME_MIN_HEIGHT = 140;

const toManual = () => useAddExpenseDraft.getState().setMode("manual");

/**
 * Chụp bill tab: frame, shutter, photo picker and flash, then "Mate đang đọc bill…". The result goes into the draft
 * and the sheet shows the form. Leaving the tab unmounts the pane, which drops a result that arrives later.
 */
export function BillPane({
  categories,
  currency,
  groupName,
}: {
  categories: readonly CategoryRow[];
  currency: Currency;
  groupName: string | null;
}) {
  const { appSettings } = useRepositories();
  const ai = useAiAvailable("parse_bill");
  const { billHint, refreshFeatures } = useEntryOptions();
  const checking = useCheckingFeatures();
  const [consent, setConsent] = useState<boolean | null>(null);
  // "Đọc lại" starts the pane with the photo to send again: no camera, and consent was given for the first read.
  const [reading, setReading] = useState<string | null>(() => useAddExpenseDraft.getState().billReread);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    void appSettings.get<boolean>(BILL_PRIVACY_KEY).then((v) => alive.current && setConsent(!!v));
    return () => {
      alive.current = false;
    };
  }, [appSettings]);

  const send = useCallback(
    async (uri: string) => {
      try {
        const bill = await parseBill(
          uri,
          categories.map((c) => c.name),
          currency,
        );
        if (!alive.current) return;
        haptics.light();
        const category = categories.find((c) => c.name === bill.category)?.id ?? null;
        useAddExpenseDraft
          .getState()
          .applyBill(
            uri,
            bill,
            category,
            currency,
            bill.other_currency ? groupCurrencyQuestion(groupName ?? "", currency.code) : null,
          );
      } catch (e) {
        if (!alive.current) return;
        haptics.error();
        useAddExpenseDraft.getState().billFailed(uri, e instanceof ApiError ? billErrorMessage(e.code) : t.readError);
      }
    },
    [categories, currency, groupName],
  );
  const read = useCallback(
    (uri: string) => {
      useAddExpenseDraft.getState().newBillPhoto(uri);
      setReading(uri);
      return send(uri);
    },
    [send],
  );

  useEffect(() => {
    const uri = useAddExpenseDraft.getState().billReread;
    if (!uri) return;
    useAddExpenseDraft.setState({ billReread: null });
    void send(uri);
  }, [send]);

  if (reading) return <Reading uri={reading} />;

  if (!ai.available) {
    const loading = ai.reason === "loading" || checking;
    return (
      <Dark testID="bill-unavailable">
        <Text style={styles.message} testID="bill-unavailable-reason">
          {loading ? t.checking : billHint}
        </Text>
        <GradientButton
          testID="bill-recheck"
          label={t.recheck}
          disabled={loading}
          onPress={() => refreshFeatures(true)}
          style={styles.wide}
        />
        <TextLink testID="bill-manual" label={vi.bill.manual} onPress={toManual} />
      </Dark>
    );
  }

  if (consent === null) return <Dark testID="bill-loading" />;

  if (!consent) {
    return (
      <Dark testID="bill-privacy">
        <Text style={styles.title}>{vi.bill.privacyTitle}</Text>
        <Text style={styles.message}>{vi.bill.privacy}</Text>
        <GradientButton
          testID="bill-accept"
          label={vi.bill.accept}
          onPress={() => {
            setConsent(true);
            void appSettings.set(BILL_PRIVACY_KEY, true);
          }}
          style={styles.wide}
        />
        <TextLink testID="bill-manual" label={vi.bill.manual} onPress={toManual} />
      </Dark>
    );
  }

  return <Camera onPhoto={read} />;
}

function Camera({ onPhoto }: { onPhoto: (uri: string) => void }) {
  const e2e = isE2E();
  const frame = useFrameSize();
  const cameraRef = useRef<CameraView>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  const [permission, setPermission] = useState<PermissionInfo | null>(null);
  const [torch, setTorch] = useState(false);
  const [ready, setReady] = useState(e2e);
  const [error, setError] = useState(false);

  useEffect(() => {
    alive.current = true;
    if (!e2e) {
      void (async () => {
        const now = await getPermissionInfo("camera");
        // Opening this tab is the ask for the camera, so the system question comes right away.
        const info = now.state !== "granted" && now.canAskAgain ? await requestPermissionInfo("camera") : now;
        if (alive.current) setPermission(info);
      })();
    }
    return () => {
      alive.current = false;
    };
  }, [e2e]);

  const run = async (take: () => Promise<string | null>) => {
    if (busy.current) return;
    busy.current = true;
    setError(false);
    try {
      const uri = await take();
      if (alive.current && uri) onPhoto(uri);
    } catch {
      if (alive.current) setError(true);
    } finally {
      busy.current = false;
    }
  };

  const capture = () => {
    haptics.light();
    void run(async () => {
      if (e2e) return getBillImageSource().capture();
      const photo = await cameraRef.current?.takePictureAsync({ quality: 1 });
      if (!photo) throw new Error("no photo");
      return compressBill(photo);
    });
  };

  const granted = e2e || permission?.state === "granted";
  const denied = !e2e && permission !== null && permission.state !== "granted";
  const canCapture = granted && ready;

  return (
    <Dark
      testID="bill-camera"
      background={
        granted && !e2e ? (
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            onCameraReady={() => setReady(true)}
          />
        ) : null
      }
    >
      {denied ? null : <ScanFrame width={frame.width} height={frame.height} line={false} />}
      {denied ? (
        <View style={styles.denied}>
          <Text style={styles.message} testID="bill-camera-denied">
            {t.permissionDenied}
          </Text>
          <TextLink testID="bill-open-settings" label={vi.scan.openSettings} onPress={() => void openAppSettings()} />
        </View>
      ) : (
        <Text
          style={styles.message}
          testID={error ? "bill-camera-error" : "bill-hint"}
          accessibilityRole={error ? "alert" : undefined}
        >
          {error ? t.cameraError : t.hint}
        </Text>
      )}
      <View style={styles.controls}>
        <PressableScale
          testID="bill-pick"
          accessibilityRole="button"
          accessibilityLabel={t.pick}
          onPress={() => void run(() => getBillImageSource().pick())}
          style={styles.round}
        >
          <ImageIcon color={camera.text} size={24} />
        </PressableScale>
        <PressableScale
          testID="bill-capture"
          accessibilityRole="button"
          accessibilityLabel={t.capture}
          accessibilityState={{ disabled: !canCapture }}
          disabled={!canCapture}
          onPress={capture}
          style={[styles.shutter, !canCapture && styles.off]}
        >
          <View style={styles.shutterInner} />
        </PressableScale>
        <PressableScale
          testID="bill-flash"
          accessibilityRole="button"
          accessibilityLabel={torch ? t.flashOff : t.flashOn}
          accessibilityState={{ selected: torch, disabled: !granted }}
          disabled={!granted}
          onPress={() => setTorch((on) => !on)}
          style={[styles.round, torch && styles.roundOn, !granted && styles.off]}
        >
          <FlashIcon color={torch ? camera.bg : camera.text} size={24} />
        </PressableScale>
      </View>
    </Dark>
  );
}

function Reading({ uri }: { uri: string }) {
  const reduceMotion = useReduceMotion();
  const frame = useFrameSize();
  return (
    <Dark testID="bill-reading">
      <View style={styles.center}>
        <Image
          source={{ uri }}
          resizeMode="contain"
          style={{ position: "absolute", width: frame.width - 24, height: frame.height - 24 }}
          accessibilityLabel={t.photo}
        />
        <ScanFrame width={frame.width} height={frame.height} />
      </View>
      <View style={styles.status} accessibilityLiveRegion="polite">
        <View style={styles.statusRow}>
          <MateRobot size={32} variant="white" active={!reduceMotion} />
          <Text style={styles.title}>{t.reading}</Text>
        </View>
        <Text style={styles.message}>{t.readingHint}</Text>
      </View>
      <TextLink testID="bill-manual-instead" label={t.manualInstead} onPress={toManual} />
    </Dark>
  );
}

function useFrameSize() {
  const { height } = useWindowDimensions();
  const h = Math.max(FRAME_MIN_HEIGHT, Math.min(FRAME_HEIGHT, Math.round(height * SHEET_SHARE - AROUND_FRAME)));
  return { width: Math.round((h * FRAME_WIDTH) / FRAME_HEIGHT), height: h };
}

function TextLink({ testID, label, onPress }: { testID: string; label: string; onPress: () => void }) {
  return (
    <PressableScale testID={testID} accessibilityRole="button" onPress={onPress} style={styles.link}>
      <Text style={styles.linkText}>{label}</Text>
    </PressableScale>
  );
}

/** The camera area is dark in both themes, as in the design. */
function Dark({ testID, background, children }: { testID: string; background?: ReactNode; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root} testID={testID}>
      {background}
      <ScrollView
        testID="bill-scroll"
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 30) }]}
      >
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: camera.bg,
  },
  scroll: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingTop: 18,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
  },
  center: { alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fontFamily.semibold, fontSize: 16, color: camera.text, textAlign: "center" },
  message: { fontFamily: fontFamily.regular, fontSize: fontSize.body, color: camera.text, textAlign: "center" },
  wide: { alignSelf: "stretch" },
  denied: { alignItems: "center" },
  link: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12 },
  linkText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: camera.text },
  status: { alignItems: "center", gap: 8 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  controls: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", justifyContent: "space-around" },
  round: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: camera.round,
  },
  roundOn: { backgroundColor: camera.accent },
  off: { opacity: 0.4 },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: camera.text, padding: 5 },
  shutterInner: { flex: 1, borderRadius: 34, backgroundColor: camera.text },
});
