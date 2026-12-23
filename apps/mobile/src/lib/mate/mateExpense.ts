import type { MateAiAnswer, MateAiRequest } from "../../api/mate";
import type { Repositories } from "../../db/RepositoriesProvider";
import { vi } from "../../i18n/vi";
import { localDateToDate } from "../stats/dayPopup";
import { draftFromAi } from "./aiExpense";
import type { MateReply } from "./chat";
import { toLocalDate } from "./dayWords";
import { splitGroupPrefix, type MateGroup } from "./groupDetect";
import { fitsSentence, isOutOfScope } from "./guard";
import { loadMateCard } from "./mateCard";
import {
  parseAmountAnswer,
  parseMateExpense,
  type MateDraft,
  type MateHints,
  type PayerQuestion,
} from "./parseExpense";
import {
  ADD_EXPENSE_ACTION,
  MANUAL_ACTION,
  OFFLINE_REPLY,
  REFUSE_QUESTIONS,
  REFUSE_REPLY,
  RETRY_ACTION,
  switchedReply,
} from "./replies";

export type MateExpenseDeps = {
  repos: Pick<Repositories, "transactions" | "groups" | "groupExpenses" | "categories">;
  now: () => Date;
  isOnline: () => boolean;
  askAi: (body: MateAiRequest) => Promise<MateAiAnswer>;
  /** The group on the "Đang ghi vào nhóm" card. */
  currentGroupId: () => Promise<string | null>;
  /** Keeps a group for this sentence and the next ones. */
  selectGroup: (groupId: string) => Promise<void>;
  /** Opens "Ghi vào nhóm nào?"; null when it was closed without a choice. */
  pickGroup: (sentence: string) => Promise<string | null>;
  /** Opens "Tạo nhóm"; the sentence is run again in the new group. */
  createGroup: (name: string, sentence: string) => void;
  openManual: (sentence: string, groupId: string) => void;
  /** A row was written: the page under the popup reloads. */
  onSaved: () => void;
};

export type MateExpense = {
  /** A typed or spoken sentence, or the answer to "… hết bao nhiêu vậy bạn?". */
  submit: (sentence: string) => Promise<MateReply[]>;
  /** Runs a sentence in a group the user picked or just created. */
  runIn: (sentence: string, groupId: string) => Promise<MateReply[]>;
};

type Draft = Omit<MateDraft, "groupSwitched">;

const withoutPrefix = (sentence: string) => splitGroupPrefix(sentence)?.rest ?? sentence;

/** Adds expenses from sentences: on-device rules first, the AI only when they fail, then a card. */
export function createMateExpense(d: MateExpenseDeps): MateExpense {
  const { repos } = d;
  /** The sentence that still needs an amount. Only the very next message can answer it. */
  let waiting: { sentence: string; groupId: string } | null = null;

  async function loadGroups(): Promise<MateGroup[]> {
    const rows = await repos.groups.listGroups();
    return rows.map((g) => ({
      id: g.id,
      name: g.name,
      // Without a profile name my display name is empty, which the server refuses for the whole request.
      members: g.members.map((m) => ({ id: m.id, name: m.displayName || vi.groups.me, isMe: m.isMe })),
    }));
  }

  /** Selects the group and returns the "Đã chuyển sang …" notice when it replaces another one. */
  async function moveTo(group: MateGroup): Promise<MateReply[]> {
    const before = await d.currentGroupId();
    if (before === group.id) return [];
    await d.selectGroup(group.id);
    return before ? [{ text: switchedReply(group.name), notice: true }] : [];
  }

  async function save(draft: Draft, group: MateGroup): Promise<MateReply[]> {
    const now = d.now();
    const at = draft.date === toLocalDate(now) ? now : localDateToDate(draft.date, now);
    const row = await repos.groupExpenses.createGroupExpense({
      groupId: draft.groupId,
      amount: draft.amount,
      payerMemberId: draft.payerId,
      splitMode: "equal",
      shares: draft.split.memberIds.map((memberId) => ({ memberId })),
      occurredAt: at.toISOString(),
      categoryId: draft.categoryId ?? undefined,
      note: draft.name,
      source: "manual",
    });
    const moved = await moveTo(group);
    d.onSaved();
    const card = await loadMateCard(repos, row.id);
    return card ? [...moved, { text: "", card }] : moved;
  }

  /** Nothing is saved until the user picks who paid. */
  async function askPayer(draft: Omit<Draft, "payerId">, group: MateGroup, q: PayerQuestion): Promise<MateReply[]> {
    const saveWith = (payerId: string, g: MateGroup) =>
      save({ ...draft, payerId, split: { mode: "equal", memberIds: g.members.map((m) => m.id) } }, g);
    return [
      ...(await moveTo(group)),
      {
        text: q.reply,
        actions: [
          ...q.options.map((m) => ({
            label: m.isMe ? vi.groups.me : m.name,
            echo: true,
            run: () => saveWith(m.id, group),
          })),
          {
            label: q.addLabel,
            echo: true,
            run: async () => {
              const added = await repos.groups.addMember(group.id, q.name);
              const fresh = (await loadGroups()).find((g) => g.id === group.id) as MateGroup;
              return saveWith(added.id, fresh);
            },
          },
        ],
      },
    ];
  }

  function needsNetwork(hints: MateHints): MateReply {
    return {
      text: OFFLINE_REPLY,
      actions: [
        { label: RETRY_ACTION, run: () => runIn(hints.sentence, hints.groupId) },
        {
          label: MANUAL_ACTION,
          run: async () => {
            d.openManual(hints.sentence, hints.groupId);
            return null;
          },
        },
      ],
    };
  }

  /** The one fixed answer to everything out of scope. Nothing is read or saved for it. */
  function refusal(): MateReply {
    return {
      text: REFUSE_REPLY,
      suggests: true,
      actions: [
        {
          label: ADD_EXPENSE_ACTION,
          run: async () => {
            d.openManual("", (await d.currentGroupId()) ?? "");
            return null;
          },
        },
        ...REFUSE_QUESTIONS.map((q) => ({ label: q, echo: true, run: () => submit(q) })),
      ],
    };
  }

  async function askAi(hints: MateHints, group: MateGroup): Promise<MateReply[]> {
    if (!hints.sentence) return [{ text: vi.mate.error }];
    if (!d.isOnline()) return [needsNetwork(hints)];
    const categories = await repos.categories.listByKind("expense");
    let answer: MateAiAnswer;
    try {
      answer = await d.askAi({
        sentence: hints.sentence,
        categories: categories.map((c) => c.name),
        members: group.members.map((m) => m.name),
      });
    } catch {
      return [needsNetwork(hints)];
    }
    if (answer.intent === "refuse" || !fitsSentence(answer, hints.sentence)) return [refusal()];
    // Spending questions are answered by their own ticket (#562).
    if (answer.intent === "query") return [{ text: vi.mate.error }];
    const { payerId, ...draft } = draftFromAi(answer.expense, hints, group, categories, d.now());
    if (payerId) return save({ ...draft, payerId }, group);
    return hints.payerQuestion ? askPayer(draft, group, hints.payerQuestion) : [{ text: vi.mate.error }];
  }

  async function run(sentence: string, inGroupId?: string): Promise<MateReply[]> {
    const [all, categories] = await Promise.all([loadGroups(), repos.categories.listByKind("expense")]);
    const groups = inGroupId ? all.filter((g) => g.id === inGroupId) : all;
    const currentGroupId = inGroupId ?? (await d.currentGroupId());
    const r = parseMateExpense(sentence, { groups, currentGroupId, categories, now: d.now() });
    const groupOf = (id: string) => groups.find((g) => g.id === id) as MateGroup;
    const rest = withoutPrefix(sentence);

    switch (r.kind) {
      case "no_group":
        return [
          {
            text: r.reply,
            actions: [
              {
                label: r.actionLabel,
                run: async () => {
                  d.createGroup("", rest);
                  return null;
                },
              },
            ],
          },
        ];
      case "unknown_group":
        return [
          {
            text: r.reply,
            actions: [
              {
                label: r.createLabel,
                run: async () => {
                  d.createGroup(r.mentioned, rest);
                  return null;
                },
              },
              {
                label: r.otherLabel,
                run: async () => {
                  const id = await d.pickGroup(rest);
                  return id ? runIn(rest, id) : null;
                },
              },
            ],
          },
        ];
      case "ambiguous_group":
        return [
          {
            text: r.reply,
            actions: r.options.map((g) => ({ label: g.name, echo: true, run: () => runIn(rest, g.id) })),
          },
        ];
      case "needs_amount": {
        waiting = { sentence: rest, groupId: r.partial.groupId };
        return [...(await moveTo(groupOf(r.partial.groupId))), { text: r.reply }];
      }
      case "needs_payer": {
        const { partial } = r;
        return askPayer({ ...partial, amount: partial.amount as number }, groupOf(partial.groupId), r);
      }
      case "ready":
        return save(r.draft, groupOf(r.draft.groupId));
      case "needs_ai":
        return askAi(r.hints, groupOf(r.hints.groupId));
    }
  }

  async function runIn(sentence: string, groupId: string): Promise<MateReply[]> {
    waiting = null;
    return run(sentence, groupId);
  }

  async function submit(sentence: string): Promise<MateReply[]> {
    const question = waiting;
    waiting = null;
    if (isOutOfScope(sentence)) return [refusal()];
    const amount = question ? parseAmountAnswer(sentence) : null;
    // Read again as one sentence, so a payer who is not in the group is still asked about.
    if (question && amount !== null) return run(`${question.sentence} ${amount}`, question.groupId);
    return run(sentence);
  }

  return { submit, runIn };
}
