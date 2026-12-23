import type { MateQueryType } from "../../api/mate";
import { isLocalDate, shiftLocalDate } from "../stats/dayPopup";
import { normalizeToken } from "../voice/numberWords";
import { toLocalDate } from "./dayWords";
import { shortGroupName, type MateGroup } from "./groupDetect";
import { hasAmount, hasSpendVerb, type MateCategory, type MateCtx } from "./parseExpense";

/** What a question narrows the expenses down to. `date` is a local day `YYYY-MM-DD`. */
export type MateQueryFilter = { categoryId?: string; memberId?: string; date?: string };
/** `largestFirst`: "Ngày nào chi nhiều nhất?" Days are listed newest first otherwise. */
export type MateQuery = { type: MateQueryType; filter: MateQueryFilter; largestFirst?: true };

export type MateQueryResult =
  | { kind: "answer"; group: MateGroup; query: MateQuery }
  /** No group is selected, or the name fits several. `sentence` is the question without the group name. */
  | { kind: "ask_group"; options: MateGroup[]; sentence: string }
  | { kind: "unknown_group"; mentioned: string; sentence: string }
  | { kind: "no_group" }
  /** A question the rules don't understand. The group name is already taken out of `sentence`. */
  | { kind: "needs_ai"; group: MateGroup; sentence: string };

type Token = { raw: string; low: string; norm: string; ascii: boolean };
type Word = Pick<Token, "low" | "norm">;

const bare = (s: string) => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

function tokenize(text: string): Token[] {
  return text
    .normalize("NFC")
    .split(/\s+/)
    .map((raw) => {
      const low = bare(raw).toLowerCase();
      return { raw, low, norm: normalizeToken(low), ascii: /^[!-~]+$/.test(low) };
    })
    .filter((t) => t.low);
}

/** "trả" is never read as "trà". A word typed without diacritics fits any spelling. */
const same = (t: Token, w: Word) => t.low === w.low || (t.ascii && t.norm === w.norm);
const fits = (tokens: Token[], at: number, words: Word[]) =>
  words.length > 0 && at + words.length <= tokens.length && words.every((w, i) => same(tokens[at + i], w));
const isExact = (tokens: Token[], at: number, words: Word[]) => words.every((w, i) => tokens[at + i].low === w.low);

type Tag =
  | "group"
  | "me"
  | "who"
  | "everyone"
  | "byPerson"
  | "byCategory"
  | "byDay"
  | "recent"
  | "howMuch"
  | "what"
  | "most"
  | "total"
  | "items"
  | "owe"
  | "collect"
  | "spend"
  | "used"
  | "filler";

/** Everything a question may say besides names, categories and days. A word that is not here is not understood. */
const PHRASES: Record<Tag, string> = {
  group:
    "nhóm|nhóm mình|nhóm tôi|nhóm này|nhóm bạn|cả nhóm|cả nhóm mình|trip|trip này|chuyến|chuyến này|chuyến đi|chuyến đi này|tụi mình|bọn mình|chúng mình|chúng tôi|chúng ta",
  me: "mình|tôi|tui",
  who: "ai|những ai|có ai|người nào",
  everyone: "mọi người|mỗi người",
  byPerson: "theo người|theo từng người|theo mỗi người|từng người|theo thành viên|từng thành viên|mỗi thành viên",
  byCategory:
    "theo danh mục|theo từng danh mục|từng danh mục|mỗi danh mục|danh mục nào|các danh mục|theo loại|từng loại|loại nào",
  byDay: "theo ngày|theo từng ngày|từng ngày|mỗi ngày|ngày nào",
  recent: "gần đây|gần nhất|mới nhất|mới đây|vừa rồi|vừa qua",
  howMuch: "bao nhiêu|bao nhiêu tiền|nhiêu|nhiêu tiền",
  what: "gì|những gì",
  most: "nhiều nhất|nhiều tiền nhất",
  total: "tổng|tổng cộng|tổng số",
  items:
    "khoản|khoản chi|khoản chi tiêu|các khoản|các khoản chi|các khoản chi tiêu|những khoản|khoản nào|những khoản nào|khoản gì|chi tiêu",
  owe: "nợ|thiếu|cần trả|phải trả|chưa trả|cần phải trả|còn phải trả",
  collect: "đòi|cần đòi|phải đòi|phải thu|cần thu|được nhận",
  spend: "chi|tiêu|trả|ứng|tốn|xài|mất",
  used: "hết",
  filler:
    "đã|đang|còn|ra|có|cho|của|trong|ở|là|thì|được|rồi|vậy|thế|nhỉ|ạ|à|nhé|nha|hả|ha|ta|bạn|mate|ơi|hỏi|tiền|số tiền|đồng|danh mục|mục|tới nay|tới giờ|đến nay|đến giờ|từ trước tới nay|từ trước đến nay|cho mình xem|cho tôi xem|cho mình biết|cho tôi biết|cho mình hỏi|cho tôi hỏi|xem giúp mình|xem giúp tôi|tính giúp mình|tính giúp tôi|xem|tính",
};

const wordsOf = (s: string): Word[] => tokenize(s);
const VOCABULARY = (Object.entries(PHRASES) as [Tag, string][])
  .flatMap(([tag, list]) => list.split("|").map((p) => ({ tag, words: wordsOf(p) })))
  .sort((a, b) => b.words.length - a.words.length);

/** Short everyday forms of the default categories. */
const CATEGORY_ALIASES: Record<string, string> = { "Ăn uống": "ăn", "Di chuyển": "đi lại" };
const RELATIVE_DAYS: [string, number][] = [
  ["hôm nay", 0],
  ["bữa nay", 0],
  ["hôm qua", -1],
  ["bữa qua", -1],
  ["hôm kia", -2],
];

type Item = { at: number; len: number } & (
  | { tag: Tag }
  | { tag: "category"; id: string }
  | { tag: "day"; date: string }
  | { tag: "member"; ids: string[] }
  | { tag: "unknown" }
);

/** "22/12" is the latest such day up to today; a year in the text is taken as it is. Null for no real or a future day. */
function writtenDay(low: string, today: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(low);
  if (!m) return null;
  const on = (year: number) => `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const thisYear = Number(today.slice(0, 4));
  let date = on(m[3] ? Number(m[3]) : thisYear);
  if (!m[3] && date > today) date = on(thisYear - 1);
  return isLocalDate(date) && date <= today ? date : null;
}

const NAME_BEFORE = wordsOf("của cho với");
const NAME_AFTER = wordsOf("trả chi đã nợ thiếu còn ứng phải cần chưa");

type Scope = { group: MateGroup | null; categories: readonly MateCategory[]; today: string };

/** Splits the question into known parts, the longest first at each place. */
function scan(tokens: Token[], { group, categories, today }: Scope): Item[] {
  const accented = tokens.some((t) => !t.ascii);
  const categoryWords = categories
    .filter((c) => c.type === "expense")
    .flatMap((c) =>
      [c.name, CATEGORY_ALIASES[c.name]].filter(Boolean).map((name) => ({ id: c.id, words: wordsOf(name) })),
    );
  const memberWords = (group?.members ?? []).filter((m) => !m.isMe).map((m) => ({ id: m.id, words: wordsOf(m.name) }));
  const items: Item[] = [];

  /** The longest part of a member's name at `at`, with everybody it fits. */
  const memberAt = (at: number) => {
    const longest = Math.max(0, ...memberWords.map((m) => m.words.length));
    for (let len = Math.min(longest, tokens.length - at); len > 0; len--) {
      const found = memberWords.flatMap((m) => {
        for (let s = 0; s + len <= m.words.length; s++) {
          const part = m.words.slice(s, s + len);
          if (fits(tokens, at, part)) return [{ id: m.id, exact: isExact(tokens, at, part) }];
        }
        return [];
      });
      if (found.length > 0) return { len, ids: found.map((f) => f.id), exact: found.some((f) => f.exact) };
    }
    return null;
  };

  /** Members can be called Chi or Minh, which are also words of the question. */
  const isName = (at: number, phraseExact: boolean) => {
    const t = tokens[at];
    const capital = /^\p{Lu}(?!\p{Lu})/u.test(bare(t.raw));
    if (!phraseExact) return accented || capital;
    if (at === 0) return tokens.length > 1 && NAME_AFTER.some((w) => same(tokens[1], w));
    const before = items[items.length - 1];
    return capital || before?.tag === "owe" || NAME_BEFORE.some((w) => same(tokens[at - 1], w));
  };

  for (let at = 0; at < tokens.length;) {
    const day = RELATIVE_DAYS.find(([words]) => fits(tokens, at, wordsOf(words)));
    if (day) {
      items.push({ tag: "day", date: shiftLocalDate(today, day[1]), at, len: 2 });
      at += 2;
      continue;
    }
    const dayWord = same(tokens[at], { low: "ngày", norm: "ngay" }) && at + 1 < tokens.length ? 1 : 0;
    const date = writtenDay(tokens[at + dayWord].low, today);
    if (date) {
      items.push({ tag: "day", date, at, len: dayWord + 1 });
      at += dayWord + 1;
      continue;
    }

    const phrase = VOCABULARY.find((p) => fits(tokens, at, p.words));
    const member = memberAt(at);
    const category = categoryWords
      .filter((c) => fits(tokens, at, c.words))
      .sort((a, b) => b.words.length - a.words.length)[0];
    const afterGroupWord = items[items.length - 1]?.tag === "group";
    const phraseLen = phrase?.words.length ?? 0;
    const memberLen = member?.len ?? 0;

    // "nhóm khác" is another group, not the category Khác.
    const categoryLen = category && !(afterGroupWord && category.words[0].low === "khác") ? category.words.length : 0;
    const categoryFirst =
      categoryLen > memberLen ||
      (categoryLen === memberLen && !(member?.exact && !isExact(tokens, at, category.words)));
    if (category && categoryLen > 0 && categoryLen >= phraseLen && categoryFirst) {
      items.push({ tag: "category", id: category.id, at, len: categoryLen });
      at += categoryLen;
    } else if (
      member &&
      memberLen >= phraseLen &&
      (!phrase || memberLen > phraseLen || (member.exact && isName(at, isExact(tokens, at, phrase.words))))
    ) {
      items.push({ tag: "member", ids: member.ids, at, len: memberLen });
      at += memberLen;
    } else if (phrase) {
      items.push({ tag: phrase.tag, at, len: phraseLen });
      at += phraseLen;
    } else {
      items.push({ tag: "unknown", at, len: 1 });
      at++;
    }
  }
  return items;
}

/** The one value of a part the question names, or null when it names several. */
function filterOf(items: Item[], group: MateGroup | null): MateQueryFilter | null {
  const categories = new Set(items.flatMap((i) => (i.tag === "category" ? [i.id] : [])));
  const days = new Set(items.flatMap((i) => (i.tag === "day" ? [i.date] : [])));
  const people = new Set(items.flatMap((i) => (i.tag === "member" && i.ids.length === 1 ? i.ids : [])));
  const me = group?.members.find((m) => m.isMe);
  if (me && items.some((i) => i.tag === "me")) people.add(me.id);
  if (categories.size > 1 || days.size > 1 || people.size > 1) return null;
  const [categoryId] = categories;
  const [memberId] = people;
  const [date] = days;
  return { ...(categoryId && { categoryId }), ...(memberId && { memberId }), ...(date && { date }) };
}

const PARTIES = ["me", "who", "everyone", "member"];
const DEBT_TAGS = [...PARTIES, "group", "owe", "collect", "howMuch", "total", "items", "used"];

/** "Ai còn nợ mình?", "Mình cần trả ai?", "An còn thiếu bao nhiêu?" */
function classifyDebt(items: Item[]): MateQuery | null {
  if (items.some((i) => !DEBT_TAGS.includes(i.tag))) return null;
  const members = items.flatMap((i) => (i.tag === "member" ? [i.ids] : []));
  if (members.length > 1) return null;
  const at = items.findIndex((i) => i.tag === "owe" || i.tag === "collect");
  const isParty = (i: Item) => PARTIES.includes(i.tag);
  const kind = (i: Item | undefined) => (i?.tag === "everyone" ? "who" : i?.tag);
  const before = kind(items.slice(0, at).filter(isParty).pop());
  const after = kind(items.slice(at + 1).find(isParty));
  const collect = items[at].tag === "collect";

  if (members.length === 1) {
    if (before === "who" || after === "who") return null;
    const filter = members[0].length === 1 ? { memberId: members[0][0] } : {};
    return { type: before === "member" || collect ? "owed_to_me" : "i_owe", filter };
  }
  if (collect) return before === "who" ? null : { type: "owed_to_me", filter: {} };
  if (before === "who") return after === "who" ? null : { type: "owed_to_me", filter: {} };
  if (before === "me") return after === "me" ? null : { type: "i_owe", filter: {} };
  if (after === "me") return { type: "owed_to_me", filter: {} };
  return after === "who" ? { type: "i_owe", filter: {} } : null;
}

/** "Nhóm chi bao nhiêu?", "Hôm qua ăn uống hết bao nhiêu?", "Chi theo người", "Các khoản gần đây" */
function classifySpending(items: Item[], group: MateGroup | null): MateQuery | null {
  const has = (...tags: Item["tag"][]) => items.some((i) => tags.includes(i.tag));
  const filter = filterOf(items, group);
  if (!filter) return null;
  const spend = has("spend", "used");
  const asks = has("howMuch", "total", "items", "most");
  // A name that fits several members: show everybody instead of guessing.
  const unsurePerson = items.some((i) => i.tag === "member" && i.ids.length > 1);
  if (filter.memberId && unsurePerson) return null;

  if (has("who") && has("me")) {
    // "Mình trả ai?" is a debt; "Ai trả mình?" could be either.
    const order = items.filter((i) => ["me", "spend", "who"].includes(i.tag)).map((i) => i.tag);
    const only = items.every((i) => ["me", "spend", "who", "group", "howMuch"].includes(i.tag));
    return only && order.join() === "me,spend,who" ? { type: "i_owe", filter: {} } : null;
  }
  const byPerson = has("byPerson") || unsurePerson || has("who") || (has("everyone") && asks);
  const dimensions = [has("byCategory"), byPerson, has("byDay")].filter(Boolean).length;
  if (dimensions > 1) return null;
  if (has("byCategory") && !filter.categoryId) return { type: "by_category", filter };
  if (has("byDay") && !filter.date) return { type: "by_day", filter, ...(has("most") && { largestFirst: true }) };
  if (byPerson) {
    const enough = has("byPerson") || (spend && (has("who") || asks));
    return enough && !filter.memberId ? { type: "by_person", filter } : null;
  }
  if (has("byCategory", "byDay", "everyone")) return null;
  if (has("most")) {
    // "Chi nhiều nhất cho gì?" is about categories. The largest single expense is not something the rules answer.
    const forWhat = spend && !filter.categoryId && !has("howMuch", "items", "recent");
    return forWhat ? { type: "by_category", filter } : null;
  }
  if (has("recent")) return spend || has("items", "what") ? { type: "recent", filter } : null;

  const about = spend || has("total", "items");
  const narrowed = Object.keys(filter).length > 0;
  if (filter.memberId && !about) return null;
  if (has("what") && !(spend || has("items"))) return null;
  if (!asks && !has("what")) return null;
  if (filter.categoryId) return { type: "by_category", filter };
  if (filter.memberId) return { type: "by_person", filter };
  if (narrowed) return { type: "by_day", filter };
  if (has("howMuch", "total")) return about ? { type: "group_total", filter } : null;
  return { type: "recent", filter };
}

function classify(all: Item[], group: MateGroup | null): MateQuery | null {
  const items = all.filter((i) => i.tag !== "filler");
  if (items.length === 0 || items.some((i) => i.tag === "unknown")) return null;
  return items.some((i) => i.tag === "owe" || i.tag === "collect")
    ? classifyDebt(items)
    : classifySpending(items, group);
}

type Mention = { group: MateGroup; at: number; len: number };

/** Groups named in the question, by full or short name. At one place only the longest name counts. */
function findMentions(tokens: Token[], ctx: MateCtx, scope: Scope): Mention[] {
  const found: Mention[] = [];
  for (const group of ctx.groups) {
    const names = [group.name, shortGroupName(group.name)].map(wordsOf);
    for (const words of names) {
      const at = tokens.findIndex((_, i) => fits(tokens, i, words));
      if (at < 0) continue;
      const introduced = at > 0 && ["nhóm", "trip", "chuyến"].some((w) => same(tokens[at - 1], wordsOf(w)[0]));
      // A group called "Ăn uống" or "An" has to be introduced: on its own the word is a category or a member.
      const own = scan(tokens.slice(at, at + words.length), scope);
      if (!introduced && own.every((i) => i.tag !== "unknown")) continue;
      found.push({ group, at, len: words.length });
      break;
    }
  }
  return found.filter((m) => !found.some((x) => x.len > m.len && x.at < m.at + m.len && m.at < x.at + x.len));
}

const textOf = (tokens: Token[]) => tokens.map((t) => t.raw).join(" ");

/** "Nhóm Vũng Tàu chi bao nhiêu?" when there is no such group. */
function unknownGroup(tokens: Token[], items: Item[]): { mentioned: string; rest: Token[] } | null {
  const at = items.findIndex((x, i) => x.tag === "group" && x.len === 1 && items[i + 1]?.tag === "unknown");
  if (at < 0) return null;
  let end = at + 1;
  while (items[end]?.tag === "unknown") end++;
  const from = items[at + 1].at;
  const to = items[end - 1].at + items[end - 1].len;
  if (!/^\p{Lu}/u.test(bare(tokens[from].raw))) return null;
  const mentioned = bare(textOf(tokens.slice(from, to)));
  return { mentioned, rest: [...tokens.slice(0, from), ...tokens.slice(to)] };
}

/**
 * Recognises a spending question with on-device rules, or returns null when the sentence is no question. Every word has
 * to be understood, so a question is never answered with numbers it did not ask for. Pure: `ctx.now` is injected.
 */
export function parseMateQuery(text: string, ctx: MateCtx): MateQueryResult | null {
  // An amount with a spending verb ("tốn 200k ăn trưa") is an expense, never a question.
  if (hasSpendVerb(text) && hasAmount(text)) return null;
  const all = tokenize(text);
  const today = toLocalDate(ctx.now);
  const current = ctx.groups.find((g) => g.id === ctx.currentGroupId) ?? null;
  const scopeOf = (group: MateGroup | null): Scope => ({ group, categories: ctx.categories, today });

  const mentions = findMentions(all, ctx, scopeOf(current));
  const mentioned = mentions.length > 0;
  const tokens = all.filter((_, i) => !mentions.some((m) => i >= m.at && i < m.at + m.len));
  const sentence = textOf(tokens);
  // Two groups with the same name: the selected one is meant. Two names: the user has to choose.
  const sameName = mentions.every((m) => m.at === mentions[0].at);
  const named =
    mentions.length === 1 ? mentions[0] : sameName ? mentions.find((m) => m.group.id === current?.id) : undefined;
  const group = named?.group ?? (mentioned ? null : (current ?? (ctx.groups.length === 1 ? ctx.groups[0] : null)));

  const items = scan(tokens, scopeOf(group));
  const query = classify(items, group);
  if (query && group) return { kind: "answer", group, query };
  if (!query && !mentioned) {
    const missing = unknownGroup(tokens, items);
    if (missing && classify(scan(missing.rest, scopeOf(group)), group)) {
      if (ctx.groups.length === 0) return { kind: "no_group" };
      return { kind: "unknown_group", mentioned: missing.mentioned, sentence: textOf(missing.rest) };
    }
  }
  const isQuestion =
    query !== null ||
    items.some((i) => i.tag === "howMuch" || ((i.tag === "who" || i.tag === "most") && !hasAmount(text)));
  if (!isQuestion) return null;
  if (ctx.groups.length === 0) return query ? { kind: "no_group" } : null;
  if (!group)
    return { kind: "ask_group", options: mentioned ? mentions.map((m) => m.group) : [...ctx.groups], sentence };
  return { kind: "needs_ai", group, sentence };
}

/** The query for a `type` picked by the AI. What it narrows down to is read from the sentence on the device. */
export function queryOfType(type: MateQueryType, sentence: string, group: MateGroup, ctx: MateCtx): MateQuery {
  const items = scan(tokenize(sentence), { group, categories: ctx.categories, today: toLocalDate(ctx.now) });
  const isDebt = type === "owed_to_me" || type === "i_owe";
  const filter = filterOf(isDebt ? items.filter((i) => i.tag === "member") : items, group) ?? {};
  return { type, filter };
}
