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
  /** Integer VND. */
  amount: number;
  payerName: string;
  splitMode: "equal" | "amount" | "percent";
  shareCount: number;
  categoryName: string;
  groupName: string;
  /** Local day `YYYY-MM-DD`. */
  date: string;
};

/** One reply of Mate: fixed text, a notice pill or an expense card, with optional buttons. */
export type MateReply = {
  text: string;
  notice?: boolean;
  card?: MateCard;
  actions?: MateAction[];
  /** The buttons are only ideas for what to say next: they go away with the user's next message. */
  suggests?: boolean;
};
