import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Keyboard, Platform, type ReturnKeyTypeOptions, type TextInputProps } from "react-native";

/** next: focus the following field. done-submit: run the form's main save. done-close: only close the keyboard. search: close, keep results. */
export type FormKeyMode = "next" | "done-submit" | "done-close" | "search";

type SubmitBehavior = NonNullable<TextInputProps["submitBehavior"]>;
type Focusable = { focus: () => void };
const NUMERIC: readonly TextInputProps["keyboardType"][] = ["number-pad", "decimal-pad", "numeric"];

/**
 * Runs `action` at most once at a time. The lock is set synchronously, so a return key and the main button
 * pressed in the same tick start it once. It is released when the returned promise settles
 * (or on the next macrotask for a synchronous action).
 */
export function useSingleFlight<A extends unknown[]>(action: (...args: A) => unknown) {
  const busy = useRef(false);
  const actionRef = useRef(action);
  useEffect(() => {
    actionRef.current = action;
  });
  return useCallback((...args: A) => {
    if (busy.current) return;
    busy.current = true;
    const release = () => {
      busy.current = false;
    };
    let result: unknown;
    try {
      result = actionRef.current(...args);
    } catch (e) {
      release();
      throw e;
    }
    if (result && typeof (result as Promise<unknown>).then === "function") {
      (result as Promise<unknown>).then(release, release);
    } else {
      setTimeout(release, 0);
    }
  }, []);
}

export type FormKeysOptions = {
  /** The form's MAIN save only. Never pay, open a bank app, delete, restore or confirm a popup from a key (rule 5). */
  onAction?: () => unknown;
  /** Returns a reason when the input is invalid; the action is then not run. */
  validate?: () => string | null | undefined;
  /** Shows the reason returned by `validate`. */
  onInvalid?: (reason: string) => void;
};

/**
 * Keyboard-key rule for a form. Spread `keys.field(name, { mode })` on each TextInput and call `keys.submit()`
 * from the main button, so the key and the button share the same checks and single-flight guard.
 */
export function useFormKeys(order: string[], opts: FormKeysOptions = {}) {
  const id = useId();
  const accessoryId = `form-keys-${id}`;
  const [refs] = useState(() => new Map<string, Focusable | null>());
  const [modes] = useState(() => new Map<string, FormKeyMode>());
  const orderRef = useRef(order);
  const optsRef = useRef(opts);
  useEffect(() => {
    orderRef.current = order;
    optsRef.current = opts;
  });
  const lastFocused = useRef<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);

  const runAction = useSingleFlight(() => optsRef.current.onAction?.());

  const submit = useCallback(() => {
    const reason = optsRef.current.validate?.();
    if (reason) {
      optsRef.current.onInvalid?.(reason);
      const name = lastFocused.current;
      if (name) refs.get(name)?.focus();
      return;
    }
    Keyboard.dismiss();
    runAction();
  }, [runAction, refs]);

  const press = useCallback(
    (name: string) => {
      const mode = modes.get(name);
      if (mode === "next") {
        const next = orderRef.current[orderRef.current.indexOf(name) + 1];
        if (next) refs.get(next)?.focus();
      } else if (mode === "done-submit") {
        submit();
      } else {
        Keyboard.dismiss();
      }
    },
    [submit, refs, modes],
  );

  const field = useCallback(
    (name: string, o: { mode: FormKeyMode; keyboardType?: TextInputProps["keyboardType"] }) => {
      modes.set(name, o.mode);
      return {
        ref: (node: Focusable | null) => {
          refs.set(name, node);
        },
        returnKeyType: (o.mode === "next" ? "next" : o.mode === "search" ? "search" : "done") as ReturnKeyTypeOptions,
        submitBehavior: (o.mode === "done-close" || o.mode === "search" ? "blurAndSubmit" : "submit") as SubmitBehavior,
        onSubmitEditing: () => press(name),
        onFocus: () => {
          lastFocused.current = name;
          setFocused(name);
        },
        ...(Platform.OS === "ios" && NUMERIC.includes(o.keyboardType) ? { inputAccessoryViewID: accessoryId } : {}),
      };
    },
    [accessoryId, press, refs, modes],
  );

  return useMemo(
    () => ({
      field,
      submit,
      press,
      accessoryId,
      focused,
      /** Mode of the focused field, for the accessory bar label. */
      focusedMode: focused ? modes.get(focused) : undefined,
    }),
    [field, submit, press, accessoryId, focused, modes],
  );
}

export type FormKeys = ReturnType<typeof useFormKeys>;
