/** Bounding box of a recognised line, in image pixels. */
export type TextBox = { x: number; y: number; width: number; height: number };

/** A recognised line of text; `box` is present when the platform provides positions. */
export type RecognizedLine = { text: string; box?: TextBox };

/** On-device OCR: image uri in, recognised text lines out. Plain strings mean no positions. */
export type TextRecognizer = { recognize(uri: string): Promise<Array<string | RecognizedLine>> };
