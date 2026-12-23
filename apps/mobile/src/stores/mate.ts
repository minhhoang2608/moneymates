import { create } from "zustand";

import { vi } from "@/i18n/vi";
import type { MateAction, MateAnswer, MateCard, MateReply } from "@/lib/mate/chat";

export type { MateReply } from "@/lib/mate/chat";
export type MateMessageKind = "user" | "mate" | "error" | "notice" | "card";
export type MateChatMessage = {
  id: number;
  kind: MateMessageKind;
  text: string;
  card?: MateCard;
  answer?: MateAnswer;
  /** Buttons that still wait for an answer. */
  actions?: MateAction[];
  /** The buttons go away with the user's next message. */
  suggests?: boolean;
};
export type MateSubmitHandler = (sentence: string) => Promise<MateReply[]>;

type State = {
  open: boolean;
  messages: MateChatMessage[];
  draft: string;
  status: "idle" | "processing";
  /** "Mình vẫn đang nghĩ" with Huỷ / Nhập tay, while a live AI request has been pending for 4 s. */
  slow: MateReply | null;
  setSlow: (reply: MateReply | null) => void;
  /** Presses a button of the slow message. It works while the request is pending. */
  actSlow: (index: number) => Promise<void>;
  openPopup: () => void;
  closePopup: () => void;
  setDraft: (text: string) => void;
  submit: (sentence: string) => Promise<void>;
  /** Presses a button of a message. The buttons go away once it leads to a reply. */
  act: (messageId: number, index: number) => Promise<void>;
  /** Shows replies that did not come from typing, for example after "Tạo nhóm". */
  receive: (work: () => Promise<MateReply[]>) => Promise<void>;
  reset: () => void;
};

let handler: MateSubmitHandler = async () => [];
let nextId = 1;

/** The add-expense and question handler plugs in here. Pass null to restore the default (no replies). */
export function setSubmitHandler(fn: MateSubmitHandler | null): void {
  handler = fn ?? (async () => []);
}

function toMessage(r: MateReply): MateChatMessage {
  const kind = r.card || r.answer ? "card" : r.notice ? "notice" : "mate";
  const { text, card, answer, actions, suggests } = r;
  return { id: nextId++, kind, text, card, answer, actions, suggests };
}

/** Adds the user's message and drops the ideas for what to say that stood above it. */
const withUserMessage = (messages: MateChatMessage[], text: string): MateChatMessage[] => [
  ...messages.map((m) => (m.suggests && m.actions ? { ...m, actions: undefined } : m)),
  { id: nextId++, kind: "user", text },
];

const errorMessage = (): MateChatMessage => ({ id: nextId++, kind: "error", text: vi.mate.error });

export const useMate = create<State>((set, get) => {
  const append = (added: MateChatMessage[]) =>
    set((s) => ({ messages: [...s.messages, ...added], status: "idle", slow: null }));
  const receive = async (work: () => Promise<MateReply[]>) => {
    set({ status: "processing" });
    try {
      append((await work()).map(toMessage));
    } catch {
      append([errorMessage()]);
    }
  };
  return {
    open: false,
    messages: [],
    draft: "",
    status: "idle",
    slow: null,
    setSlow: (slow) => set({ slow }),
    actSlow: async (index) => {
      const action = get().slow?.actions?.[index];
      if (!action) return;
      set({ slow: null });
      try {
        await action.run();
      } catch {
        // The request ends by itself; nothing else to show.
      }
    },
    openPopup: () => set({ open: true }),
    closePopup: () => set({ open: false }),
    setDraft: (draft) => set({ draft }),
    submit: async (sentence) => {
      const text = sentence.trim();
      if (!text || get().status === "processing") return;
      set((s) => ({ messages: withUserMessage(s.messages, text), draft: "" }));
      await receive(() => handler(text));
    },
    act: async (messageId, index) => {
      const action = get().messages.find((m) => m.id === messageId)?.actions?.[index];
      if (!action || get().status === "processing") return;
      const setActions = (actions: MateAction[] | undefined) =>
        set((s) => ({ messages: s.messages.map((m) => (m.id === messageId ? { ...m, actions } : m)) }));
      const before = get().messages.find((m) => m.id === messageId)?.actions;
      set({ status: "processing" });
      if (action.echo) {
        setActions(undefined);
        set((s) => ({ messages: withUserMessage(s.messages, action.label) }));
      }
      try {
        const replies = await action.run();
        if (replies) setActions(undefined);
        append((replies ?? []).map(toMessage));
      } catch {
        // Nothing was decided: the buttons stay, so the user can try again.
        setActions(before);
        append([errorMessage()]);
      }
    },
    receive,
    reset: () => set({ open: false, messages: [], draft: "", status: "idle", slow: null }),
  };
});
