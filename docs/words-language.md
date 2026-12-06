# Book language (English or Spanish printed books)

Word search, crossword and Sudoku books can be written in English or Spanish. Everything printed
inside the book follows the language you pick: the title and title page, interior headings, puzzle
instructions, Across/Down (Horizontales/Verticales), clues, word lists, answers, Solutions headings
and labels, page labels such as “Puzzle 1” / “Pasatiempo 1”, and front or back matter. The app UI
(buttons, steps, Next, labels in the tool) stays in English.

When Spanish is chosen, Create with AI writes Spanish titles, themes, words and clues. Sudoku
puzzles stay numbers; only the surrounding book text is translated. Mystery books stay English.

- **Where it lives:** `src/lib/bookCopy.ts` (per-language string table for fixed book chrome — write
  these as a native speaker would, not as a gloss), `src/lib/wordsLang.ts` (helpers),
  `src/components/ui/WordsLanguage.tsx` (the per-tool choice and the “Book language: English | Spanish”
  toggle). There is no saved project file in this app, so the choice is kept per tool in
  `localStorage` (`puzzle-generator.book-language.v1.{word-search|crossword|sudoku}`). An older
  `puzzle-generator.words-language.v1.{tool}` value is still read and migrated. English until someone
  picks Spanish.
- **One pipeline for typed, pasted and AI words.** The word list keeps the original with its accents
  (CORAZÓN, NIÑO, PINGÜINO). The grid form (`gridForm` in the word search engine, `cwLetters` for
  crosswords) is uppercase, accents and ü off (Á→A, Ü→U), **Ñ kept**, other characters dropped.
  Placement, fitting, length counts and duplicates all use the grid form.
- **Filler:** a Spanish word search draws Ñ as filler too, at a third of the weight of a normal
  letter. English grids are unchanged. Crosswords have no filler. Sudoku grids are unchanged.
- **AI:** `bookLanguage: "en" | "es"` on the plan, word-list, crossword and Sudoku front-matter
  requests (`wordsLanguage` is still accepted as an alias). Spanish asks for Spanish titles, intros,
  words (with accents and ñ; lengths counted without accents) and crossword clues (accents, ñ, ¿ and
  ¡), validated as Spanish and checked against the blocklist. Sanitizers fold accents for English
  (CAFÉ → CAFE, no longer CAF) and keep them for Spanish.
- **Blocklist:** Spanish books check the English list plus a basic Spanish list (`blocklistEsData.ts`,
  hashed like the English one). Regenerate with
  `node scripts/blocklist-hashes.mjs tokens.txt stems.txt es > src/lib/wordsearch/blocklistEsData.ts`
  from plain lists kept outside the repo. An innocent stem must contain the whole blocked token
  (COMPUTA, not COMPUT). For Spanish *words and clues* (AI word lists, crossword clues) the English
  list only counts when the token is 5+ letters or the whole word: its short fragments (DIE, GUN, SOD,
  TARD, BOMB) sit inside DIENTE, SEGUNDO, TODOS, TARDE and BOMBERO. The grid scan stays strict.
  NEGRO/NEGROS (the colour) are stems for Spanish.
- **Imported files:** CSV and text files are decoded as UTF-8, UTF-16 (BOM) or, failing that, Windows-1252
  (Excel's plain "CSV" on Spanish Windows), so accents and ñ survive (`decodeText` in `lib/paste/files.ts`).
- **Crossword clues:** when Spanish is chosen, typed, pasted and AI clues may use accents, ñ, ¿ and
  ¡; the Spanish blocklist is applied to the clue text as well as the answers. The answer grid and
  the Solutions page use the grid form (accents off, Ñ kept). Across/Down print as Horizontales/
  Verticales. PDF fonts already include á é í ó ú ü ñ ¿ ¡.
- **Review:** `node scripts/words-language-shots.mjs` (screenshots at 1440 and 390 of the guided
  Book language step plus a Spanish puzzle page and solution page for each of the three tools;
  needs the mock sign-in app) and `npx tsx scripts/words-language-review.ts` (Spanish PDF pages for
  word search, crossword and Sudoku).
- **Whole-matrix check:** `BASE_URL=http://localhost:3010 OUT=review/matrix npx tsx scripts/matrix-check.mts`
  drives every tool × way of adding content (paste with themes, one theme, CSV, every accepted file type,
  Create with AI) × English/Spanish through the real UI, exports each PDF and checks it
  (`scripts/matrix/pdfcheck.ts`). `npx tsx scripts/matrix-api.mts` exercises the Create-with-AI routes
  (shapes, validation, Spanish, paid gate). Both need the mock sign-in app with `BEDROCK_MOCK=1`.
