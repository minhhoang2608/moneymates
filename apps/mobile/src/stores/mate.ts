import { create } from "zustand";

import { vi } from "@/i18n/vi";

export type MateMessageKind = "user" | "mate" | "error";
export type MateChatMessage = { id: number; kind: MateMessageKind; text: string };
/** What a plugged-in handler returns for one sentence. Later tickets extend this with cards. */
export type MateReply = { text: string };
export type MateSubmitHandler = (sentence: string) => Promise<MateReply[]>;

type State = {
  open: boolean;
  messages: MateChatMessage[];
  draft: string;
  status: "idle" | "processing";
  openPopup: () => void;
  closePopup: () => void;
  setDraft: (text: string) => void;
  submit: (sentence: string) => Promise<void>;
  reset: () => void;
};

let handler: MateSubmitHandler = async () => [];
let nextId = 1;

/** The add-expense and query tickets plug in here. Pass null to restore the default (no replies). */
export function setSubmitHandler(fn: MateSubmitHandler | null): void {
  handler = fn ?? (async () => []);
}

export const useMate = create<State>((set, get) => ({
  open: false,
  messages: [],
  draft: "",
  status: "idle",
  openPopup: () => set({ open: true }),
  closePopup: () => set({ open: false }),
  setDraft: (draft) => set({ draft }),
  submit: async (sentence) => {
    const text = sentence.trim();
    if (!text || get().status === "processing") return;
    set((s) => ({
      messages: [...s.messages, { id: nextId++, kind: "user", text }],
      draft: "",
      status: "processing",
    }));
    let added: MateChatMessage[];
    try {
      const replies = await handler(text);
      added = replies.map((r) => ({ id: nextId++, kind: "mate" as const, text: r.text }));
    } catch {
      added = [{ id: nextId++, kind: "error", text: vi.mate.error }];
    }
    set((s) => ({ messages: [...s.messages, ...added], status: "idle" }));
  },
  reset: () => set({ open: false, messages: [], draft: "", status: "idle" }),
}));
