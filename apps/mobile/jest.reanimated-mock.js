// Minimal JS stand-in for react-native-reanimated (its native runtime is missing under Jest).
// jest.setup.js registers it globally. expo-router's testing library replaces that mock with an
// empty object, so router tests that render animated components re-register it (after the import) with
// Object.assign(require("react-native-reanimated"), require("../../jest.reanimated-mock")).
module.exports = (() => {
  const React = require("react");
  const createAnimatedComponent = (C) => C;
  const builder = (ms) => {
    const b = new Proxy(() => b, {
      get: (_t, key) => (key === "__builder" ? true : key === "getDuration" ? () => ms : () => b),
    });
    return b;
  };
  const layoutBuilder = () => ({ duration: (ms) => builder(ms) });
  return {
    __esModule: true,
    // Lazy: requiring react-native here can re-enter this mock through a circular import.
    default: {
      get View() {
        return require("react-native").View;
      },
      get ScrollView() {
        return require("react-native").ScrollView;
      },
      createAnimatedComponent,
    },
    createAnimatedComponent,
    LayoutAnimationConfig: ({ children }) => children,
    useSharedValue: (init) => {
      const ref = React.useRef({ value: init, get: () => ref.current.value, set: (v) => (ref.current.value = v) });
      return ref.current;
    },
    useAnimatedStyle: (fn) => fn(),
    useEvent: () => () => {},
    useHandler: () => ({ context: {}, doDependenciesDiffer: false, useWeb: false }),
    withTiming: (to, _cfg, cb) => {
      cb?.(true);
      return to;
    },
    withSpring: (to, _cfg, cb) => {
      cb?.(true);
      return to;
    },
    withDelay: (_ms, anim) => anim,
    runOnJS: (fn) => fn,
    withRepeat: (anim) => anim,
    withSequence: (...anims) => anims[anims.length - 1],
    cancelAnimation: () => {},
    Easing: { linear: (t) => t, inOut: (f) => f, bezier: () => (t) => t },
    FadeIn: layoutBuilder(),
    FadeOut: layoutBuilder(),
    SlideInDown: layoutBuilder(),
    SlideOutDown: layoutBuilder(),
    LinearTransition: layoutBuilder(),
    ReduceMotion: { System: "system", Always: "always", Never: "never" },
  };
})();
