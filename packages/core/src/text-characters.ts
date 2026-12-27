/**
 * The kinds of character that the text cleaner (clean-text.ts) tells apart. Each list holds Unicode numbers, one or a range at a time.
 * They are written out, so every phone, the server and the database agree, whichever version of Unicode each knows. The function
 * clean_text in the database holds the same lists: clean-text.integration.test.ts fails if one is changed without the other.
 */

/** Ways to end a line, other than the ordinary one. */
export const LINE_ENDS = "b-d 85 2028-2029";
/** Spaces, other than the ordinary one. */
export const OTHER_SPACES = "9 a0 1680 2000-200a 202f 205f 3000";

/** Never kept: control characters, what turns or steers the direction of reading, and what takes a place and shows nothing. */
export const HIDDEN_CHARACTERS =
  // Control characters.
  "1-8 e-1f 7f-84 86-9f " +
  // Direction.
  "61c 200e-200f 202a-202e 2066-2069 " +
  // Fillers, joiners of words, and marks for programs.
  "ad 34f 115f-1160 17b4-17b5 180e 200b 2060-2065 206a-206f 2800 3164 feff ffa0 fff0-fffc 1bca0-1bca3 1d173-1d17a " +
  // Variation selectors but the two that emoji use, and tags.
  "180b-180d 180f fe00-fe0d e0000-e0fff " +
  // Numbers that Unicode has promised never to use.
  "fdd0-fdef fffe-ffff";

/** What an emoji can be, and the signs that are drawn as one. */
export const PICTURES =
  "a9 ae 203c 2049 2122 2139 2190-21ff 2300-2328 232b-23ff 24c2 25a0-27bf 2900-297f 2b00-2bff 3030 303d 3297 3299 1f000-1faff";

/** The letters that a joiner can shape: Arabic (with Urdu), and the scripts of India and Sri Lanka from Devanagari to Sinhala. */
export const JOINING_LETTERS =
  "620-64a 66e-66f 671-6d3 6d5 6e5-6e6 6ee-6ef 6fa-6fc 6ff 750-77f 8a0-8c9 903-939 93b 93d-940 949-94c 94e-950 958-961 " +
  "971-980 982-9b9 9bd-9c0 9c7-9cc 9ce-9e1 9f0-9f1 9fc a03-a39 a3e-a40 a59-a5e a72-a74 a83-ab9 abd-ac0 ac9-acc ad0-ae1 af9 " +
  "b02-b39 b3d-b3e b40 b47-b4c b57-b61 b71 b83-bbf bc1-bcc bd0-bd7 c01-c03 c05-c39 c3d c41-c44 c58-c61 c80 c82-c83 c85-cb9 " +
  "cbd-cbe cc0-cc4 cc7-ccb cd5-ce1 cf1-cf3 d02-d3a d3d-d40 d46-d4c d4e d54-d57 d5f-d61 d7a-d7f d82-dc6 dcf-dd1 dd8-ddf " +
  "df2-df3";
/** The sign in each of those scripts that joins a letter to the next. */
export const JOINING_SIGNS = "94d 9cd a4d acd b4d bcd c4d ccd d4d dca";

/** Marks drawn on the letter before them, which can be piled up: Unicode 16's kinds Mn and Me, and the few others it sorts. */
export const STACKING_MARKS =
  "300-34e 350-36f 483-489 591-5bd 5bf 5c1-5c2 5c4-5c5 5c7 610-61a 64b-65f 670 6d6-6dc 6df-6e4 6e7-6e8 6ea-6ed 711 730-74a " +
  "7a6-7b0 7eb-7f3 7fd 816-819 81b-823 825-827 829-82d 859-85b 897-89f 8ca-8e1 8e3-902 93a 93c 941-948 94d 951-957 962-963 " +
  "981 9bc 9c1-9c4 9cd 9e2-9e3 9fe a01-a02 a3c a41-a42 a47-a48 a4b-a4d a51 a70-a71 a75 a81-a82 abc ac1-ac5 ac7-ac8 acd " +
  "ae2-ae3 afa-aff b01 b3c b3f b41-b44 b4d b55-b56 b62-b63 b82 bc0 bcd c00 c04 c3c c3e-c40 c46-c48 c4a-c4d c55-c56 c62-c63 " +
  "c81 cbc cbf cc6 ccc-ccd ce2-ce3 d00-d01 d3b-d3c d41-d44 d4d d62-d63 d81 dca dd2-dd4 dd6 e31 e34-e3a e47-e4e eb1 eb4-ebc " +
  "ec8-ece f18-f19 f35 f37 f39 f71-f7e f80-f84 f86-f87 f8d-f97 f99-fbc fc6 102d-1030 1032-1037 1039-103a 103d-103e " +
  "1058-1059 105e-1060 1071-1074 1082 1085-1086 108d 109d 135d-135f 1712-1715 1732-1734 1752-1753 1772-1773 17b7-17bd 17c6 " +
  "17c9-17d3 17dd 1885-1886 18a9 1920-1922 1927-1928 1932 1939-193b 1a17-1a18 1a1b 1a56 1a58-1a5e 1a60 1a62 1a65-1a6c " +
  "1a73-1a7c 1a7f 1ab0-1ace 1b00-1b03 1b34 1b36-1b3a 1b3c 1b42 1b44 1b6b-1b73 1b80-1b81 1ba2-1ba5 1ba8-1bad 1be6 1be8-1be9 " +
  "1bed 1bef-1bf3 1c2c-1c33 1c36-1c37 1cd0-1cd2 1cd4-1ce0 1ce2-1ce8 1ced 1cf4 1cf8-1cf9 1dc0-1dff 20d0-20f0 2cef-2cf1 2d7f " +
  "2de0-2dff 302a-302f 3099-309a a66f-a672 a674-a67d a69e-a69f a6f0-a6f1 a802 a806 a80b a825-a826 a82c a8c4-a8c5 a8e0-a8f1 " +
  "a8ff a926-a92d a947-a951 a953 a980-a982 a9b3 a9b6-a9b9 a9bc-a9bd a9c0 a9e5 aa29-aa2e aa31-aa32 aa35-aa36 aa43 aa4c aa7c " +
  "aab0 aab2-aab4 aab7-aab8 aabe-aabf aac1 aaec-aaed aaf6 abe5 abe8 abed fb1e fe20-fe2f 101fd 102e0 10376-1037a 10a01-10a03 " +
  "10a05-10a06 10a0c-10a0f 10a38-10a3a 10a3f 10ae5-10ae6 10d24-10d27 10d69-10d6d 10eab-10eac 10efc-10eff 10f46-10f50 " +
  "10f82-10f85 11001 11038-11046 11070 11073-11074 1107f-11081 110b3-110b6 110b9-110ba 110c2 11100-11102 11127-1112b " +
  "1112d-11134 11173 11180-11181 111b6-111be 111c0 111c9-111cc 111cf 1122f-11231 11234-11237 1123e 11241 112df 112e3-112ea " +
  "11300-11301 1133b-1133c 11340 1134d 11366-1136c 11370-11374 113bb-113c0 113ce-113d0 113d2 113e1-113e2 11438-1143f " +
  "11442-11444 11446 1145e 114b3-114b8 114ba 114bf-114c0 114c2-114c3 115b2-115b5 115bc-115bd 115bf-115c0 115dc-115dd " +
  "11633-1163a 1163d 1163f-11640 116ab 116ad 116b0-116b7 1171d 1171f 11722-11725 11727-1172b 1182f-11837 11839-1183a " +
  "1193b-1193e 11943 119d4-119d7 119da-119db 119e0 11a01-11a0a 11a33-11a38 11a3b-11a3e 11a47 11a51-11a56 11a59-11a5b " +
  "11a8a-11a96 11a98-11a99 11c30-11c36 11c38-11c3d 11c3f 11c92-11ca7 11caa-11cb0 11cb2-11cb3 11cb5-11cb6 11d31-11d36 11d3a " +
  "11d3c-11d3d 11d3f-11d45 11d47 11d90-11d91 11d95 11d97 11ef3-11ef4 11f00-11f01 11f36-11f3a 11f40-11f42 11f5a 13440 " +
  "13447-13455 1611e-16129 1612d-1612f 16af0-16af4 16b30-16b36 16f4f 16f8f-16f92 16fe4 16ff0-16ff1 1bc9d-1bc9e 1cf00-1cf2d " +
  "1cf30-1cf46 1d165-1d169 1d16d-1d172 1d17b-1d182 1d185-1d18b 1d1aa-1d1ad 1d242-1d244 1da00-1da36 1da3b-1da6c 1da75 1da84 " +
  "1da9b-1da9f 1daa1-1daaf 1e000-1e006 1e008-1e018 1e01b-1e021 1e023-1e024 1e026-1e02a 1e08f 1e130-1e136 1e2ae 1e2ec-1e2ef " +
  "1e4ec-1e4ef 1e5ee-1e5ef 1e8d0-1e8d6 1e944-1e94a";
