import { capitalizeFirst } from "./capitalize";
import type { MateAiAnswer, MateAiRequest } from "../../api/mate";
import type { Repositories } from "../../db/RepositoriesProvider";
import { vi } from "../../i18n/vi";
import { currencyOf } from "../currency";
import { groupCurrencyQuestion, isAmountWord } from "../money";
import { localDateToDate } from "../stats/dayPopup";
import { draftFromAi } from "./aiExpense";
import type { MateReply } from "./chat";
import { toLocalDate } from "./dayWords";
import { findGroupPhrase, type MateGroup } from "./groupDetect";
import { mateAiFailure, type MateAiFailure } from "./aiErrors";
import { fitsSentence, isOutOfScope } from "./guard";
import { loadMateCard } from "./mateCard";
import {
  hasAmount,
  hasSpendVerb,
  readAmountAnswer,
  parseMateExpense,
  type MateCtx,
  type MateDraft,
  type MateHints,
  type PayerQuestion,
} from "./parseExpense";
import { parseMateQuery, queryOfType, type MateQuery } from "./parseQuery";
import { answerMateQuery } from "./queries";
import {
  ADD_EXPENSE_ACTION,
  CREATE_GROUP_ACTION,
  MANUAL_ACTION,
  CANCELLED_REPLY,
  CANCEL_ACTION,
  MATE_SLOW_MS,
  OFFLINE_REPLY,
  RATE_LIMIT_REPLY,
  SLOW_REPLY,
  TIMEOUT_REPLY,
  UNAVAILABLE_REPLY,
  OTHER_GROUP_LABEL,
  REFUSE_QUESTIONS,
  REFUSE_REPLY,
  RETRY_ACTION,
  switchedReply,
} from "./replies";

export type MateExpenseDeps = {
  repos: Pick<Repositories, "transactions" | "groups" | "groupExpenses" | "categories" | "settlements"> &
    Partial<Pick<Repositories, "customCurrencies">>;
  now: () => Date;
  isOnline: () => boolean;
  askAi: (body: MateAiRequest, opts?: { signal?: AbortSignal }) => Promise<MateAiAnswer>;
  /** The AI has been silent for `MATE_SLOW_MS`: shows "still thinking" with Huỷ / Nhập tay. */
  onSlow?: (reply: MateReply) => void;
  /** The AI request ended (answer, error or cancel): the "still thinking" message goes away. */
  onSlowEnd?: () => void;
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

const withoutPrefix = (sentence: string, groups: readonly MateGroup[]) =>
  findGroupPhrase(sentence, groups)?.rest ?? sentence;

/** The sentence without its numbers and their unit words ("lẩu 20 euro" → "lẩu"), so an answer can be added to it. */
function withoutAmounts(sentence: string): string {
  const out: string[] = [];
  const words = sentence.normalize("NFC").trim().split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    if (!/\d/.test(words[i])) {
      out.push(words[i]);
      continue;
    }
    if (i + 1 < words.length && isAmountWord(words[i + 1].replace(/[.,;!?]+$/, ""))) i++;
  }
  return out.join(" ");
}

/** Answers spending questions and adds expenses: on-device rules first, the AI only when they fail, then a card. */
export function createMateExpense(d: MateExpenseDeps): MateExpense {
  const { repos } = d;
  /** The sentence that still needs an amount. Only the very next message can answer it. */
  let waiting: { sentence: string; groupId: string } | null = null;

  async function loadGroups(): Promise<MateGroup[]> {
    const rows = await repos.groups.listGroups();
    const own = rows.some((g) => g.currency !== "VND") ? ((await repos.customCurrencies?.list()) ?? []) : [];
    return rows.map((g) => ({
      id: g.id,
      name: g.name,
      currency: (({ code, minorDigits }) => ({ code, minorDigits }))(currencyOf(g.currency, own)),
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
      note: capitalizeFirst(draft.name),
      source: "manual",
    });
    const moved = await moveTo(group);
    d.onSaved();
    const card = await loadMateCard(repos, row.id);
    return card ? [...moved, { text: "", card }] : moved;
  }

  /** Nothing is saved until the user picks who paid. */
  async function askPayer(draft: Omit<Draft, "payerId">, group: MateGroup, q: PayerQuestion): Promise<MateReply[]> {
    // Fewer shares than members means the sentence named who shares: a member added now doesn't join them.
    const namedShares = draft.split.memberIds.length < group.members.length;
    const saveWith = (payerId: string, g: MateGroup) =>
      save(
        {
          ...draft,
          payerId,
          split: {
            mode: "equal",
            memberIds: namedShares ? draft.split.memberIds : g.members.map((m) => m.id),
          },
        },
        g,
      );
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
          ...(q.name
            ? [
                {
                  label: q.addLabel,
                  echo: true,
                  run: async () => {
                    const added = await repos.groups.addMember(group.id, q.name);
                    const fresh = (await loadGroups()).find((g) => g.id === group.id) as MateGroup;
                    return saveWith(added.id, fresh);
                  },
                },
              ]
            : []),
        ],
      },
    ];
  }

  function aiFailed(kind: Exclude<MateAiFailure, "cancelled">, hints: MateHints): MateReply {
    const retry = { label: RETRY_ACTION, run: () => runIn(hints.sentence, hints.groupId) };
    const manual = {
      label: MANUAL_ACTION,
      run: async () => {
        d.openManual(hints.sentence, hints.groupId);
        return null;
      },
    };
    switch (kind) {
      case "offline":
        return { text: OFFLINE_REPLY, actions: [retry, manual] };
      case "timeout":
        return { text: TIMEOUT_REPLY, actions: [retry, manual] };
      case "unavailable":
        return { text: UNAVAILABLE_REPLY, actions: [retry, manual] };
      case "rate_limited":
        return { text: RATE_LIMIT_REPLY, actions: [manual] };
    }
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

  /** `question` is set when the rules saw a spending question: then nothing is ever saved. */
  async function askAi(hints: MateHints, group: MateGroup, question: boolean, ctx: MateCtx): Promise<MateReply[]> {
    if (!hints.sentence) return [{ text: vi.mate.error }];
    if (!d.isOnline()) return [aiFailed("offline", hints)];
    const { categories } = ctx;
    const controller = new AbortController();
    let ended: "cancel" | "manual" | null = null;
    const stop = (by: "cancel" | "manual") => {
      ended = by;
      controller.abort();
    };
    const slowTimer = setTimeout(() => {
      d.onSlow?.({
        text: SLOW_REPLY,
        actions: [
          {
            label: CANCEL_ACTION,
            run: async () => {
              stop("cancel");
              return null;
            },
          },
          {
            label: MANUAL_ACTION,
            run: async () => {
              stop("manual");
              d.openManual(hints.sentence, hints.groupId);
              return null;
            },
          },
        ],
      });
    }, MATE_SLOW_MS);
    let answer: MateAiAnswer;
    try {
      answer = await d.askAi(
        {
          sentence: hints.sentence,
          categories: categories.map((c) => c.name),
          members: group.members.map((m) => m.name),
          ...(group.currency && group.currency.code !== "VND"
            ? { currency: group.currency.code, decimals: group.currency.minorDigits }
            : {}),
        },
        { signal: controller.signal },
      );
    } catch (e) {
      const kind = mateAiFailure(e, d.isOnline());
      if (kind === "cancelled") return ended === "cancel" ? [{ text: CANCELLED_REPLY }] : [];
      return [aiFailed(kind, hints)];
    } finally {
      clearTimeout(slowTimer);
      d.onSlowEnd?.();
    }
    if (ended) return ended === "cancel" ? [{ text: CANCELLED_REPLY }] : [];
    if (answer.intent === "refuse" || !fitsSentence(answer, hints.sentence)) return [refusal()];
    if (answer.intent === "query") {
      // An amount with a spending verb is an expense, never a summary: ask to rephrase instead.
      if (!question && hasAmount(hints.sentence) && hasSpendVerb(hints.sentence)) return [{ text: vi.mate.error }];
      return [await reply(queryOfType(answer.type, hints.sentence, group, ctx), group, ctx, true)];
    }
    if (question) return [{ text: vi.mate.error }];
    if (answer.expense.amount === null) {
      if (!group.currency || group.currency.code === "VND") return [{ text: vi.mate.error }];
      // The AI saw another currency: ask for the group's, keep the sentence, save nothing.
      waiting = { sentence: withoutAmounts(hints.sentence), groupId: group.id };
      return [{ text: groupCurrencyQuestion(group.name, group.currency?.code ?? "VND") }];
    }
    const { payerId, ...draft } = draftFromAi(
      { ...answer.expense, amount: answer.expense.amount },
      hints,
      group,
      categories,
      d.now(),
    );
    if (payerId) return save({ ...draft, payerId }, group);
    return hints.payerQuestion ? askPayer(draft, group, hints.payerQuestion) : [{ text: vi.mate.error }];
  }

  const reply = (query: MateQuery, group: MateGroup, { categories, now }: MateCtx, nameGroup: boolean) =>
    answerMateQuery(repos, query, { group, categories, now, nameGroup });

  /** Answers a spending question, or returns null when the sentence is not one. */
  async function runQuestion(sentence: string, ctx: MateCtx): Promise<MateReply[] | null> {
    const q = parseMateQuery(sentence, ctx);
    if (!q) return null;
    switch (q.kind) {
      case "answer":
        return [await reply(q.query, q.group, ctx, q.group.id !== (await d.currentGroupId()))];
      case "needs_ai": {
        const hints = { groupId: q.group.id, sentence: q.sentence, name: "", date: null };
        return askAi({ ...hints, payerId: null, payerQuestion: null }, q.group, true, ctx);
      }
      case "ask_group":
        return [
          {
            text: vi.mate.query.whichGroup,
            actions: q.options.map((g) => ({ label: g.name, echo: true, run: () => runIn(q.sentence, g.id) })),
          },
        ];
      case "unknown_group":
        return [
          {
            text: vi.mate.query.unknownGroup(q.mentioned),
            actions: [
              {
                label: OTHER_GROUP_LABEL,
                run: async () => {
                  const id = await d.pickGroup(q.sentence);
                  return id ? runIn(q.sentence, id) : null;
                },
              },
            ],
          },
        ];
      case "no_group":
        return [
          {
            text: vi.mate.query.noGroup,
            actions: [
              {
                label: CREATE_GROUP_ACTION,
                run: async () => {
                  d.createGroup("", "");
                  return null;
                },
              },
            ],
          },
        ];
    }
  }

  async function run(sentence: string, inGroupId?: string): Promise<MateReply[]> {
    const [all, categories] = await Promise.all([loadGroups(), repos.categories.listByKind("expense")]);
    const groups = inGroupId ? all.filter((g) => g.id === inGroupId) : all;
    const ctx = { groups, currentGroupId: inGroupId ?? (await d.currentGroupId()), categories, now: d.now() };
    const answer = await runQuestion(sentence, ctx);
    if (answer) return answer;
    const r = parseMateExpense(sentence, ctx);
    const groupOf = (id: string) => groups.find((g) => g.id === id) as MateGroup;
    const rest = withoutPrefix(sentence, groups);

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
      case "needs_currency": {
        waiting = { sentence: r.sentence, groupId: r.groupId };
        return [...(await moveTo(groupOf(r.groupId))), { text: r.reply }];
      }
      case "needs_payer": {
        const { partial } = r;
        return askPayer({ ...partial, amount: partial.amount as number }, groupOf(partial.groupId), r);
      }
      case "ready":
        return save(r.draft, groupOf(r.draft.groupId));
      case "needs_form":
        return [
          ...(await moveTo(groupOf(r.groupId))),
          {
            text: r.reply,
            actions: [
              {
                label: MANUAL_ACTION,
                run: async () => {
                  d.openManual(rest, r.groupId);
                  return null;
                },
              },
            ],
          },
        ];
      case "needs_ai":
        return askAi(r.hints, groupOf(r.hints.groupId), false, ctx);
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
    const group = question ? (await loadGroups()).find((g) => g.id === question.groupId) : undefined;
    const answer = question ? readAmountAnswer(sentence, group) : null;
    // Another currency again: ask once more, nothing is saved.
    if (question && group && answer && "other" in answer) {
      waiting = question;
      return [{ text: groupCurrencyQuestion(group.name, group.currency?.code ?? "VND") }];
    }
    // Read again as one sentence, so a payer who is not in the group is still asked about.
    if (question && answer && "text" in answer) return run(`${question.sentence} ${answer.text}`, question.groupId);
    return run(sentence);
  }

  return { submit, runIn };
}
