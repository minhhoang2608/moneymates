/* global jest */
require("react-native-gesture-handler/jestSetup");
// expo-crypto has no native module under Jest: back randomUUID and getRandomBytes with Node's crypto.
jest.mock("expo-crypto", () => ({
  randomUUID: () => require("node:crypto").randomUUID(),
  getRandomBytes: (n) => new Uint8Array(require("node:crypto").randomBytes(n)),
}));

// expo-camera has no native module under Jest. Tests control permission and decoding through globals.
jest.mock("expo-camera", () => {
  const React = require("react");
  const { View } = require("react-native");
  const state = { permission: { granted: true, canAskAgain: true }, lastProps: null };
  return {
    __state: state,
    CameraView: (props) => {
      state.lastProps = props;
      return React.createElement(View, { testID: "camera-view" });
    },
    useCameraPermissions: () => [state.permission, jest.fn()],
    Camera: {
      getCameraPermissionsAsync: jest.fn(async () => state.permission),
      requestCameraPermissionsAsync: jest.fn(async () => state.permission),
    },
    scanFromURLAsync: jest.fn(async () => []),
  };
});

jest.mock("expo-image-picker", () => ({
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: null })),
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: null })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
}));
jest.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  manipulateAsync: jest.fn(async (uri) => ({ uri: `${uri}#compressed`, width: 1, height: 1 })),
}));
jest.mock("expo-file-system", () => {
  const join = (parts) => parts.map((p) => (typeof p === "string" ? p : p.uri)).join("/");
  class File {
    constructor(...parts) {
      this.uri = join(parts);
    }
    copy() {}
    create() {}
    write() {}
    delete() {}
    async bytes() {
      return new Uint8Array(0);
    }
  }
  class Directory {
    constructor(...parts) {
      this.uri = join(parts);
    }
    create() {}
    delete() {}
  }
  return { File, Directory, Paths: { document: "file:///doc", cache: "file:///cache" } };
});
jest.mock("expo-document-picker", () => ({
  getDocumentAsync: jest.fn(async () => ({ canceled: true, assets: null })),
}));
jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));
// react-native-view-shot has no native module under Jest.
jest.mock("react-native-view-shot", () => ({
  captureRef: jest.fn(async () => "file:///cache/capture.png"),
  releaseCapture: jest.fn(),
}));
jest.mock("expo-media-library/legacy", () => ({
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  createAssetAsync: jest.fn(async () => ({ id: "asset-1" })),
  getAlbumAsync: jest.fn(async () => null),
  createAlbumAsync: jest.fn(async () => ({})),
  addAssetsToAlbumAsync: jest.fn(async () => true),
  saveToLibraryAsync: jest.fn(async () => undefined),
  deleteAssetsAsync: jest.fn(async () => true),
}));
jest.mock("expo-speech-recognition", () => ({
  ExpoSpeechRecognitionModule: {
    requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
    getPermissionsAsync: jest.fn(async () => ({ granted: true })),
    isRecognitionAvailable: jest.fn(() => true),
    addListener: jest.fn(() => ({ remove: jest.fn() })),
    start: jest.fn(),
    stop: jest.fn(),
  },
}));
jest.mock("expo-local-authentication", () => ({
  hasHardwareAsync: jest.fn(async () => true),
  isEnrolledAsync: jest.fn(async () => true),
  authenticateAsync: jest.fn(async () => ({ success: true })),
}));
jest.mock("react-native-qrcode-svg", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: ({ getRef, value, color, backgroundColor }) => {
      if (getRef) getRef({ toDataURL: (cb) => cb("BASE64PNG") });
      return React.createElement(View, { testID: "qr-svg", value, color, backgroundColor });
    },
  };
});
jest.mock("@react-native-community/datetimepicker", () => {
  const { View } = require("react-native");
  const React = require("react");
  return { __esModule: true, default: (props) => React.createElement(View, { ...props, testID: "datetime-picker" }) };
});

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => {}),
  selectionAsync: jest.fn(async () => {}),
  notificationAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
}));
// Reanimated needs its native runtime: a JS stand-in (jest.reanimated-mock.js). expo-router's testing library
// installs its own mock that loads "react-native-reanimated/mock", which jest.config.js maps to the same stand-in.
jest.mock("react-native-reanimated", () => require("./jest.reanimated-mock"));

// The app database is native expo-sqlite: back it with an in-memory better-sqlite3 db under Jest.
jest.mock("@/db/client", () => ({ db: require("./src/db/testing/testDb").openTestDb().db }));

// Local Android-only native modules have no native side under Jest.
jest.mock("./modules/backup-save", () => ({ loadBackupSave: jest.fn(() => null) }));
jest.mock("./modules/bank-hand-off", () => ({
  isPackageInstalled: jest.fn(async () => false),
  openIntentUri: jest.fn(async () => {}),
  sharePng: jest.fn(async () => {}),
  shareMediaImage: jest.fn(async () => {}),
}));

// expo-share-intent has no native module under Jest.
jest.mock("expo-share-intent", () => ({
  ShareIntentModule: null,
  getShareExtensionKey: () => "moneymatesShareKey",
  parseShareIntent: (v) => v,
}));

// expo-text-extractor has no native module under Jest.
jest.mock("expo-text-extractor", () => ({
  isSupported: true,
  extractTextFromImage: jest.fn(async () => []),
}));

// The first-launch onboarding gate redirects fresh databases; route tests opt in with jest.unmock.
jest.mock("@/components/onboarding/OnboardingGate", () => ({ OnboardingGate: () => null }));

// Screens read the safe-area insets; tests render them without a SafeAreaProvider.
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);

jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => true),
  setOptions: jest.fn(),
}));
