# Words language (English or Spanish puzzle words)

Only the puzzle words and the grid answers can be Spanish. Everything else stays English: the app, instructions,
headings, Solutions, crossword clues, Across/Down labels, titles and themes. Sudoku is unchanged.

- **Where it lives:** `src/lib/wordsLang.ts` (helpers), `src/components/ui/WordsLanguage.tsx` (the per-tool choice and the
  "Words: English | Spanish" toggle). There is no saved project file in this app, so the choice is kept per tool in
  `localStorage` (`puzzle-generator.words-language.v1.{word-search|crossword}`). English until someone picks Spanish.
- **One pipeline for typed, pasted and AI words.** The word list keeps the original with its accents (CORAZÓN, NIÑO,
  PINGÜINO). The grid form (`gridForm` in the word search engine, `cwLetters` for crosswords) is uppercase, accents and ü off
  (Á→A, Ü→U), **Ñ kept**, other characters dropped. Placement, fitting, length counts and duplicates all use the grid form.
- **Filler:** a Spanish word search draws Ñ as filler too, at a third of the weight of a normal letter. English grids are
  unchanged. Crosswords have no filler.
- **AI:** `wordsLanguage: "en" | "es"` on the word list and crossword requests. Spanish asks for Spanish words (with accents
  and ñ; lengths counted without accents) and, for crosswords, English clues. Plans and titles stay English.
  Sanitizers fold accents for English (CAFÉ → CAFE, no longer CAF) and keep them for Spanish.
- **Blocklist:** Spanish books check the English list plus a basic Spanish list (`blocklistEsData.ts`, hashed like the English
  one). Regenerate with `node scripts/blocklist-hashes.mjs tokens.txt stems.txt es > src/lib/wordsearch/blocklistEsData.ts`
  from plain lists kept outside the repo. An innocent stem must contain the whole blocked token (COMPUTA, not COMPUT).
- **Review:** `node scripts/words-language-shots.mjs` (screenshots at 1440 and 390, needs the mock sign-in app) and
  `npx tsx scripts/words-language-review.ts` (Spanish word search and crossword PDF pages).
