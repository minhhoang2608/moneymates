/** The group currency of an amount. */
export type MateCurrency = { code: string; minorDigits: number };

/** A button under a Mate message. */
export type MateAction = {
  label: string;
  /** Shows the label as the user's own message, as if they had typed the answer. */
  echo?: boolean;
  /** The next replies, or null when nothing was decided: the buttons then stay. */
  run: () => Promise<MateReply[] | null>;
};

/** A saved expense as the chat shows it. */
export type MateCard = {
  txnId: string;
  name: string;
  /** Integer minor units of `currency`. */
  amount: number;
  /** The group currency (VND when absent). */
  currency?: MateCurrency;
  payerName: string;
  splitMode: "equal" | "amount" | "percent";
  shareCount: number;
  categoryName: string;
  groupName: string;
  /** Local day `YYYY-MM-DD`. */
  date: string;
};

/** The answer to a spending question: fixed labels and integer VND computed on the device. */
export type MateAnswer = {
  title: string;
  /** Null when a sum says nothing, as for the recent expenses. */
  total: number | null;
  /** The group currency (VND when absent). */
  currency?: MateCurrency;
  rows: { label: string; amount: number }[];
  /** Opens Tổng kết of the group the numbers belong to. */
  summary?: { groupId: string; label: string };
};

/** One reply of Mate: fixed text, a notice pill, an expense card or an answer card, with optional buttons. */
export type MateReply = {
  text: string;
  notice?: boolean;
  card?: MateCard;
  answer?: MateAnswer;
  actions?: MateAction[];
  /** The buttons are only ideas for what to say next: they go away with the user's next message. */
  suggests?: boolean;
};
