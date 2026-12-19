# Fonts

The one font is served from this app. Nothing is requested from Google Fonts or any other site.
It is licensed under the SIL Open Font License 1.1 (see `OFL-Inter.txt`).

Inter sets the body text and the headings. Headings stand out by weight and tracking, which are the
`--heading-weight` and `--heading-tracking` tokens in `app/globals.css`, not by a second family.

| File | Family | Upstream release | Upstream file (SHA-256) |
| --- | --- | --- | --- |
| `inter-latin.woff2` | Inter 4.1 | [rsms/inter v4.1](https://github.com/rsms/inter/releases/tag/v4.1), `Inter-4.1.zip` (`9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e`) | `InterVariable.ttf` |

`SHA256SUMS` holds the checksum of each file in this folder; `lib/fonts.test.ts` fails if a file changes.

## How the file was made

It is a Latin-only subset of the upstream variable font, written as WOFF2 (fontTools 4.69.1 with brotli):

1. Limit the axes: `wght` 400 to 700 with `opsz` fixed at 14.
2. Keep the Basic Latin and Latin-1 ranges plus the general punctuation, currency and arrow characters listed in
   `unicode-range` in `app/globals.css`; keep only the `kern`, `liga`, `ccmp`, `locl`, `mark`, `mkmk`, `calt` and
   `case` features; drop hinting.

## Checksum of the upstream file the subset was cut from

- `InterVariable.ttf`: `4989b125924991b90d05b2d16e0e388c48f7d5bb8b30539bbf9c755278d0ccaf`
