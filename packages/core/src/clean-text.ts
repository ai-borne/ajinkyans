import { CLEAN_TEXT_READ_MAX } from "./constants";
import { HIDDEN_CHARACTERS, JOINING_LETTERS, JOINING_SIGNS, LINE_ENDS, OTHER_SPACES, PICTURES, STACKING_MARKS } from "./text-characters";

/**
 * Tidies the text members type: the one rule for a caption, a city, a profession and a report's note. The database does the same, step
 * by step, before each save (clean_text, in 20261227180000_clean_text.sql), and both go through clean-text-examples.ts.
 *
 * No step looks behind itself or tries a second way, so a long text takes no longer than its length.
 */

const inClass = (characters: string) => characters.replace(/[0-9a-f]+/g, "\\u{$&}").replaceAll(" ", "");
/** A list from text-characters.ts, as a pattern for any one of them. */
export const anyOf = (characters: string) => `[${inClass(characters)}]`;
const pattern = (source: string) => new RegExp(source, "gu");

const [PICTURE, LETTER, MARK] = [anyOf(PICTURES), anyOf(JOINING_LETTERS), anyOf(STACKING_MARKS)];
const JOINER = "[\\u200C\\u200D]";
/** The flags of England, Scotland and Wales, the only ones spelt with tags: a black flag, the country's letters, and an end. */
const TAG_FLAG =
  "\\u{1F3F4}\\u{E0067}\\u{E0062}(?:\\u{E0065}\\u{E006E}\\u{E0067}|\\u{E0073}\\u{E0063}\\u{E0074}|\\u{E0077}\\u{E006C}\\u{E0073})\\u{E007F}";

// An empty character and half of a pair cannot be sent to the database, so its function has no such step.
const UNSENDABLE = pattern(anyOf("0 d800-dfff"));
const LINE_END = pattern(`\\r\\n|${anyOf(LINE_ENDS)}`);
const OTHER_SPACE = pattern(anyOf(OTHER_SPACES));
const HIDDEN = pattern(`(${TAG_FLAG})|${anyOf(HIDDEN_CHARACTERS)}`);
const JOINERS = pattern(`(${JOINER})${JOINER}+`);
/** In the brackets, where a joiner or an emoji's selector has work to do. Anywhere else it is dropped. */
const JOINED = pattern(
  `(${LETTER}${MARK}*${JOINER}(?=${anyOf(JOINING_SIGNS)}?${LETTER})` +
    `|${PICTURE}\\uFE0F?\\u200D(?=${PICTURE})` +
    `|${PICTURE}[\\uFE0E\\uFE0F]` +
    `|[0-9#*]\\uFE0F(?=\\u20E3))` +
    `|[\\u200C\\u200D\\uFE0E\\uFE0F]`,
);
/** More than four marks on one letter. */
const PILED_MARKS = pattern(`(${MARK}{4})${MARK}+`);
/** More than one empty line. */
const EMPTY_LINES = /\n(?: *\n){2,}/g;

const beginning = (text: string) =>
  text.length <= CLEAN_TEXT_READ_MAX ? text : Array.from(text.slice(0, CLEAN_TEXT_READ_MAX * 2)).slice(0, CLEAN_TEXT_READ_MAX).join("");

/** The text as it is saved, or null when nothing is left of it. It never refuses. */
export function cleanText(typed: string | null | undefined): string | null {
  const text = beginning(typed ?? "")
    .replace(UNSENDABLE, "")
    .replace(LINE_END, "\n")
    .replace(OTHER_SPACE, " ")
    .replace(HIDDEN, "$1")
    .replace(JOINERS, "$1")
    .replace(JOINED, "$1")
    .replace(PILED_MARKS, "$1")
    // After the hidden ones are gone, since one can part a letter from its accent. It can take a letter apart, hence the marks again.
    .normalize("NFC")
    .replace(PILED_MARKS, "$1")
    .replace(EMPTY_LINES, "\n\n")
    .trim();
  return text === "" ? null : text;
}

/** How long a text is, counted as the database counts: an emoji of one character is one, not the two that JavaScript makes of it. */
export function textLength(text: string): number {
  let length = 0;
  for (const _character of text) length += 1;
  return length;
}
