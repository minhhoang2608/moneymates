import { create } from "zustand";

import { vi } from "@/i18n/vi";

export type MateReply = { id?: string; text: string };
export type MateMessage = { id: string; from: "user" | "mate"; text: string };
export type MateSubmitHandler = (sentence: string) => Promise<MateReply[]>;

type State = {
  open: boolean;
  messages: MateMessage[];
  draft: string;
  status: "idle" | "processing";
  openMate: () => void;
  closeMate: () => void;
  setDraft: (text: string) => void;
  submit: (sentence: string) => Promise<void>;
};

let handler: MateSubmitHandler = async () => [];
let seq = 0;
const nextId = () => `m${Date.now()}-${++seq}`;

/** Plug-in point for the add-expense and query tickets. The default handler answers nothing. */
export function setSubmitHandler(fn: MateSubmitHandler | null): void {
  handler = fn ?? (async () => []);
}

export const useMate = create<State>((set, get) => ({
  open: false,
  messages: [],
  draft: "",
  status: "idle",
  openMate: () => set({ open: true }),
  closeMate: () => set({ open: false }),
  setDraft: (draft) => set({ draft }),
  submit: async (sentence) => {
    const text = sentence.trim();
    if (!text || get().status === "processing") return;
    set((s) => ({
      messages: [...s.messages, { id: nextId(), from: "user", text }],
      draft: "",
      status: "processing",
    }));
    let replies: MateMessage[];
    try {
      const out = await handler(text);
      replies = out.map((r) => ({ id: r.id ?? nextId(), from: "mate" as const, text: r.text }));
    } catch {
      replies = [{ id: nextId(), from: "mate", text: vi.mate.error }];
    }
    set((s) => ({ messages: [...s.messages, ...replies], status: "idle" }));
  },
}));
