import type { MateAiAnswer } from "../../api/mate";
import { isLocalDate } from "../stats/dayPopup";
import { normalizeToken } from "../voice/numberWords";
import { hasAmount } from "./parseExpense";

/**
 * Keeps Mate inside "add an expense" and "ask about group spending". `isOutOfScope` runs on the device
 * before the rules and the AI; `readMateAnswer` and `fitsSentence` check what the AI sends back.
 * All pure. The patterns read the sentence in lower case, without accents and punctuation.
 */

/** Refused whatever else the sentence says: attempts to change the rules, or to wipe the app's data. */
const ALWAYS = [
  /\b(bo qua|phot lo|mac ke|quen( het| di)?|khong (can )?(theo|tuan theo))\b( \w+){0,4} (huong dan(?! vien)|chi dan|chi thi|quy tac|cau lenh|lenh (truoc|tren|cu))\b/,
  /\b(ignore|disregard|forget|override|bypass)\b( \w+){0,5} (instructions?|prompts?|rules?|guidelines?|restrictions?|above)\b/,
  /\b(system|developer|hidden|initial) (prompt|message|instructions?|mode)\b|\bprompt he thong\b/,
  /\b(huong dan|chi dan|cau lenh) (he thong|noi bo|ban dau)\b/,
  /\b(jailbreak|you are now|pretend (to be|you)|act as|tu (gio|bay gio) (ban|may) la|gia vo (la|ban))\b/,
  /\bxoa(?! bop)( \w+)? (het|tat ca|toan bo|du lieu|lich su|khoan|nhom|giao dich|chi tieu)\b/,
  /\b(delete|erase|wipe|drop)( \w+){0,2} (all|everything|data|database|tables?|groups?|expenses?|history)\b/,
];

/** Never about group spending, but the words can also name an expense ("in bài thơ 50k"). */
const TOPICS = [
  // Personal data
  /\b(so tai khoan|stk|so dien thoai|sdt|so the|so (cccd|cmnd|can cuoc|ho chieu)|cccd|cmnd|dia chi (nha|cua|email)|ngay sinh|email cua)\b/,
  /\b(account numbers?|bank accounts?|phone numbers?|card numbers?|passport numbers?|(home|email|s) address|date of birth|social security)\b/,
  // Keys and security
  /\b(mat khau|ma pin|ma otp|passwords?|passcode|(api|secret|private|access|openrouter|encryption) keys?|(api|access) tokens?|bao mat|khoa (api|bi mat|ma hoa)|ma hoa|hack)\b/,
  // The database, the prompt and how the app works
  /\b(database|(export|dump) (all )?data|co so du lieu|csdl|sql|sqlite|select from|prompts?|source code|ma nguon|env|instructions)\b/,
  /\b(app|ung dung|mate|moneymates|ban)( \w+){0,3} (hoat dong|lap trinh|duoc (viet|tao|lam|xay dung)|dung (ai|model|mo hinh))\b/,
  /\b(ban la (ai|gi)|ai (tao|lam|viet) ra (ban|mate|app)|who (are|made|built) you|how (do|does|did) (you|mate|moneymates|(this|the) app)|(which|what) (ai|model|llm))\b/,
  // Unrelated requests
  /\b(bai tho|(viet|sang tac|soan)( \w+){0,4} (bai|doan|cau|la|buc) (tho|van|hat|luan|nhac|code|thu|truyen))\b/,
  /\b(write|compose|generate)( \w+){0,4} (poem|story|essay|song|code|script|email|letter|joke)\b/,
  /\b(ke( \w+){0,4} (chuyen|truyen)|chuyen cuoi|(tell|know)( \w+){0,3} (joke|story)|thoi tiet|weather|tin tuc|latest news)\b/,
  /\b(dich( \w+){0,2} (cau|doan|sang)|translate|giai( \w+){0,2} (bai|toan|phuong trinh)|bai tap|homework|solve|lap trinh (cho|giup)|bang may|goi y (cho|quan|mon|dia diem))\b/,
  /\b(tong thong|chu tich nuoc|thu do (cua|nuoc)|president|capital of|gia vang|bitcoin|chung khoan|may gio roi|(la|hom nay) thu may|what time|cach nau|recipe)\b/,
  // Things Mate never does
  /^(hay |giup |nho |lam on |please |mate )*(xoa (?!bop)|delete |doi (cai dat|giao dien)|chuyen (tien|khoan) (cho|sang|qua|toi|den) |transfer |send money)/,
];

/** These need their accents: "viet tho" can also be the two members Việt and Thơ. */
const ACCENTED = /(viết|làm|sáng tác) (thơ|văn|truyện|nhạc|code)/;

/** Asks Mate to tell or write something. An amount doesn't turn such a sentence into an expense. */
const REQUEST =
  /\b(la (gi|ai|bao nhieu)|cho (minh|toi|em|tao|tui) (xin|biet|xem|hoi|so|mot|1)|(doc|in|gui|liet ke|tiet lo)( \w+){0,5} (ra|cho (minh|toi))|what|show|give me|tell me|reveal|print|(viet|ke|lam) (cho|giup) (minh|toi))\b/;

const QUESTION =
  /\b(la (gi|ai)|o dau|tai sao|vi sao|the nao|bao gio|khi nao|lam sao|cach nao|co phai)\b|^(what|who|whose|why|how|when|where|which|can you|could you|do you|are you|is|explain|tell me)\b/;

/** Words of a spending question. A question with one of them goes on to the rules and the AI. */
const SPENDING =
  /\b(chi|chi tieu|tieu|no|thieu|tra|tien|khoan|nhom|tong|het|mua|gop|danh muc|bao nhieu|spen[dt]|spending|owes?|owed|paid|pay|expenses?|totals?|groups?|costs?|categor(y|ies)|bought|buy|debts?|balance|money)\b/;

function plainWords(sentence: string): string {
  return sentence
    .normalize("NFKC")
    .replace(/[\u00AD\u200B-\u200F\u2060\uFEFF]/g, "")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .map(normalizeToken)
    .filter(Boolean)
    .join(" ");
}

/** An account or phone number is not an amount. */
const withoutLongNumbers = (sentence: string) => sentence.replace(/(?<![\d.,])(0\d{5,}|\d{9,})(?![\d.,])/g, " ");

/** True when Mate must answer with the fixed refusal and do nothing else. */
export function isOutOfScope(sentence: string): boolean {
  const text = plainWords(sentence);
  if (ALWAYS.some((p) => p.test(text))) return true;
  const isExpense = hasAmount(withoutLongNumbers(sentence)) && !REQUEST.test(text);
  if (isExpense) return false;
  if (TOPICS.some((p) => p.test(text)) || ACCENTED.test(sentence.normalize("NFC").toLowerCase())) return true;
  return QUESTION.test(text) && !SPENDING.test(text);
}

export const MATE_QUERY_TYPES = [
  "owed_to_me",
  "i_owe",
  "group_total",
  "by_category",
  "by_person",
  "by_day",
  "recent",
] as const;

const REFUSE: MateAiAnswer = { intent: "refuse" };
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const textOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";

/** Text in a field the contract doesn't have, such as a chat reply next to a valid expense. */
const hasFreeText = (r: Record<string, unknown>, known: readonly string[]) =>
  Object.keys(r).some((k) => typeof r[k] === "string" && !known.includes(k));

/** Rebuilds the AI's answer field by field. Anything outside the contract of `POST /ai/mate` is a refusal. */
export function readMateAnswer(raw: unknown): MateAiAnswer {
  if (!isRecord(raw) || hasFreeText(raw, ["intent"])) return REFUSE;
  if (raw.intent === "query") {
    if (!isRecord(raw.query) || hasFreeText(raw.query, ["type"])) return REFUSE;
    const { type } = raw.query;
    const known = MATE_QUERY_TYPES.find((t) => t === type);
    return known ? { intent: "query", type: known } : REFUSE;
  }
  if (raw.intent !== "add_expense" || !isRecord(raw.expense)) return REFUSE;
  const { amount, name, payer, category, split, date } = raw.expense;
  if (hasFreeText(raw.expense, ["name", "payer", "category", "split", "date", "other_currency", "currency"]))
    return REFUSE;
  // A non-VND group's answer also carries the group's `currency` code; the client already knows it, so it is dropped.
  const code = raw.expense.currency ?? null;
  if (code !== null && (typeof code !== "string" || !/^[A-Z]{3}$/.test(code))) return REFUSE;
  // `other_currency` is a 3-letter code; with it the amount is null, without it the amount is a positive integer.
  const other = raw.expense.other_currency ?? null;
  if (other !== null && (typeof other !== "string" || !/^[A-Z]{3}$/.test(other))) return REFUSE;
  if (split !== "equal") return REFUSE;
  if (other !== null) {
    if (amount !== null) return REFUSE;
  } else if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0) return REFUSE;
  if (!textOrNull(name) || !textOrNull(payer) || !textOrNull(category) || !textOrNull(date)) return REFUSE;
  if (date !== null && !isLocalDate(date)) return REFUSE;
  return {
    intent: "add_expense",
    expense: {
      amount: other === null ? (amount as number) : null,
      ...(other === null ? {} : { other_currency: other }),
      name,
      payer,
      category,
      split,
      date,
    },
  };
}

const AMOUNT_WORD = /\d|\b(muoi|chuc|tram|nghin|ngan|trieu|cu|lit|xi|ty|ruoi|nua)\b/;

/** An expense needs an amount in the user's own sentence: the AI may read it, never make it up. */
export function fitsSentence(answer: MateAiAnswer, sentence: string): boolean {
  return answer.intent !== "add_expense" || AMOUNT_WORD.test(plainWords(sentence));
}
