import { CLEAN_TEXT_READ_MAX } from "./constants";

// Test support: what a member types and what is saved. One table, run through the app's cleaner and the database's, so the two cannot
// drift apart. Characters that cannot be seen are written by their numbers.
export type TextExample = readonly [name: string, typed: string, saved: string | null];
const same = (name: string, text: string): TextExample => [name, text, text];

const ENGLAND = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}";
const FAMILY = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}";

/** What real people type. It is saved exactly as it came. */
export const KEPT_TEXT: readonly TextExample[] = [
  same("Marathi", "सातारा सैनिक स्कूलच्या आठवणी, १९९८"),
  same("Marathi with the joiner that shapes a letter", "दुसऱ्या वर्षी र्\u200Dहास झाला"),
  same("Hindi with the joiner that keeps two letters apart", "क्\u200Cष और क्\u200Dष"),
  same("Hindi with every sign on one letter", "हिन्दी में ज़्यादा फ़ोटो, माँ"),
  same("Bengali with a joiner before the sign that joins", "র\u200D্যাব"),
  same("Urdu with a joiner between letters", "یہ\u200Cاں"),
  same("Tamil and Malayalam", "தமிழ் മലയാളം"),
  same("Marathi with emoji", "किल्ले अजिंक्यतारा \u{1F3F0}\u{1F305} मस्त!"),
  same("a joined family", FAMILY),
  same("a skin tone, alone and joined", "\u{1F44D}\u{1F3FD} \u{1F469}\u{1F3FD}\u200D\u{1F680}"),
  same("a red heart, joined to fire", "\u2764\uFE0F \u2764\uFE0F\u200D\u{1F525}"),
  same("an emoji shown as plain ink", "\u2600\uFE0E"),
  same("a head that nods", "\u{1F642}\u200D\u2195\uFE0F"),
  same("a keycap", "1\uFE0F\u20E3"),
  same("the flags of India and England, and a pirate's", `\u{1F1EE}\u{1F1F3} ${ENGLAND} \u{1F3F4}\u200D\u2620\uFE0F`),
  same("ordinary punctuation", "It’s “us” – Class of ’98… (B/W) #1 & 50% @ ₹20; a_b*c <3 \\1 $1 'x'"),
  same("accents", "Café Zürich, Việt Nam"),
  same("four marks on one letter", "x\u0316\u0323\u0301\u0302"),
  same("one empty line between two", "first\n\nsecond"),
  same("words typed as code", "<script>alert(1)</script>"),
];

/** Each kind of character that is never saved. Every one goes through every field. */
export const HIDDEN_KINDS: readonly (readonly [name: string, character: string])[] = [
  ["a control character", "\u0007"],
  ["the control character of an escape", "\u001B"],
  ["a later control character", "\u009F"],
  ["one that turns the direction round", "\u202E"],
  ["one that embeds a direction", "\u202B"],
  ["one that isolates a direction", "\u2067"],
  ["a mark of direction", "\u200F"],
  ["an Arabic mark of direction", "\u061C"],
  ["a space with no width", "\u200B"],
  ["a word joiner", "\u2060"],
  ["a byte order mark", "\uFEFF"],
  ["a soft hyphen", "\u00AD"],
  ["a grapheme joiner", "\u034F"],
  ["a Hangul filler", "\u3164"],
  ["an empty Braille cell", "\u2800"],
  ["a tag outside a flag", "\u{E0041}"],
  ["an unusual variation selector", "\uFE00"],
  ["a variation selector of the second set", "\u{E0100}"],
  ["an emoji's selector on a letter", "\uFE0F"],
  ["a joiner between English letters", "\u200D"],
  ["a non-joiner between English letters", "\u200C"],
];

const marks = (count: number) => "\u0301\u0316".repeat(count / 2);

/** Text that is tidied on its way in. */
export const TIDIED_TEXT: readonly TextExample[] = [
  ...HIDDEN_KINDS.map(([name, hidden]): TextExample => [`${name}, within a word`, `Pu${hidden}ne`, "Pune"]),
  ...HIDDEN_KINDS.map(([name, hidden]): TextExample => [`${name}, alone`, hidden, null]),
  ["spaces at both ends, of any kind", " \u00A0\u3000Pune\u2003\t\n", "Pune"],
  ["other spaces between words", "New\u00A0Delhi\tCantt", "New Delhi Cantt"],
  ["nothing", "", null],
  ["only spaces and lines", " \n \t\r\n ", null],
  ["an accent typed as two characters", "Cafe\u0301", "Café"],
  ["an accent parted from its letter by a hidden character", "Cafe\u200B\u0301", "Café"],
  ["a Hindi letter in its other form", "\u0958", "\u0915\u093C"],
  ["many marks on one letter", `x${marks(40)}y`, "x\u0316\u0316\u0301\u0301y"],
  ["many marks with hidden characters among them", `x${"\u0301\u034F\u0301\u200D".repeat(20)}y`, "x\u0301\u0301\u0301\u0301y"],
  ["many marks on a Marathi letter", `क${"\u0902".repeat(30)}`, `क${"\u0902".repeat(4)}`],
  ["many empty lines", "first\n\n\n\n\nsecond", "first\n\nsecond"],
  ["empty lines with spaces in them", "first\n  \n \n\u200B\n \nsecond", "first\n\nsecond"],
  ["lines ended in other ways", "a\r\nb\rc\u2028d\u2029e\u0085f\u000Bg", "a\nb\nc\nd\ne\nf\ng"],
  ["a joiner at the end of a word, or twice", "क\u200D ख\u200D\u200Dग", "क ख\u200Dग"],
  ["a joiner between an emoji and a letter", "\u{1F44D}\u200Dok", "\u{1F44D}ok"],
  ["a flag made of other tags", "\u{1F3F4}\u{E0068}\u{E0069}\u{E007F}", "\u{1F3F4}"],
  ["a flag with a tag too many", `${ENGLAND}\u{E0068}`, ENGLAND],
  ["an emoji's selector twice", "\u2764\uFE0F\uFE0F", "\u2764\uFE0F"],
  ["a number with an emoji's selector and no keycap", "1\uFE0F2", "12"],
  ["what lies past the part that is read", `Pune${"\u200B".repeat(CLEAN_TEXT_READ_MAX)}tail`, "Pune"],
];

export const TEXT_EXAMPLES = [...KEPT_TEXT, ...TIDIED_TEXT];

/** Long text made to be slow to clean. Each is cleaned well inside a second, by the app and by the database. */
export const HEAVY_TEXT: readonly (readonly [name: string, text: string])[] = (
  [
    ["hidden characters", "\u200B"],
    ["marks in the wrong order", "\u0301\u0316"],
    ["marks parted by hidden characters", "\u0301\u034F\u0316"],
    ["marks and joiners", "क\u094D\u200D\u094D"],
    ["musical marks", "\u{1D165}\u{1D16D}"],
    ["empty lines and spaces", "\n   "],
    ["spaces", " "],
    ["joiners", "\u200D\u200C"],
    ["joined emoji", "\u{1F469}\u200D"],
    ["tags", "\u{1F3F4}\u{E0067}\u{E0062}"],
    ["plain letters", "a"],
  ] as const
).map(([name, part]) => [name, `a${part.repeat(Math.ceil(1_000_000 / part.length))}b`]);

/** Random text from the characters that the rules turn on. Seeded, so a failure comes back. */
export function mixedTexts(count: number): string[] {
  const pool = [..."aeA1# \n\r\t'<", ..."\u200C\u200D\uFE0E\uFE0F\uFE01\u200B\u202E\u034F\u00AD\uFEFF\u20E3", ..."\u0301\u0300\u0323\u0316\u0338\u0350\u07EB\u0711",
    ..."कषन\u094D\u093C\u0958\u0902\u093Eর\u09CD\u09BC\u09C7\u09BEآس\u200D\u200D", ..."\u{1F469}\u{1F3FD}❤\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E007F}←〈\u{1D15E}\u{1D165}Ω한각"];
  let seed = 17;
  const next = (below: number) => (seed = (seed * 48_271) % 2_147_483_647) % below;
  return Array.from({ length: count }, () => Array.from({ length: 1 + next(24) }, () => pool[next(pool.length)]).join(""));
}
