# Fonts

Both fonts are served from this app. Nothing is requested from Google Fonts or any other site.
Both are licensed under the SIL Open Font License 1.1 (see the `OFL-*.txt` files).

| File | Family | Upstream release | Upstream file (SHA-256) |
| --- | --- | --- | --- |
| `inter-latin.woff2` | Inter 4.1 | [rsms/inter v4.1](https://github.com/rsms/inter/releases/tag/v4.1), `Inter-4.1.zip` (`9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e`) | `InterVariable.ttf` |
| `source-serif-4-latin.woff2` | Source Serif 4.005 | [adobe-fonts/source-serif 4.005R](https://github.com/adobe-fonts/source-serif/releases/tag/4.005R), `source-serif-4.005_WOFF2.zip` (`af10e80dcd2296748b04cb9917db9f7ba0ae65101165fd2f0c16b9812d9abd28`) | `VAR/SourceSerif4Variable-Roman.ttf.woff2` |

`SHA256SUMS` holds the checksum of each file in this folder; `lib/fonts.test.ts` fails if a file changes.

## How the files were made

Each is a Latin-only subset of the upstream variable font, written as WOFF2 (fontTools 4.69.1 with brotli):

1. Limit the axes: Inter `wght` 400 to 700 with `opsz` fixed at 14; Source Serif 4 `wght` 400 to 700 with `opsz` fixed at 32.
2. Keep the Basic Latin and Latin-1 ranges plus the general punctuation, currency and arrow characters listed in
   `unicode-range` in `app/globals.css`; keep only the `kern`, `liga`, `ccmp`, `locl`, `mark`, `mkmk`, `calt` and
   `case` features; drop hinting.
3. Source Serif 4 reserves the name "Source". The OFL does not let a modified font keep a reserved name, so in the
   subset's internal name table "Source Serif 4" reads "Serif 4 Latin". The copyright and licence notices are unchanged.
   The CSS family name in `globals.css` stays "Source Serif 4"; it is only a label for the app's own stylesheet.

## Checksums of the upstream files the subsets were cut from

- `InterVariable.ttf`: `4989b125924991b90d05b2d16e0e388c48f7d5bb8b30539bbf9c755278d0ccaf`
- `SourceSerif4Variable-Roman.ttf.woff2`: `940a76eda1388de39d38c8e7a79bf6ea058a387faee0a9f33c8d25c6ba05e1be`
