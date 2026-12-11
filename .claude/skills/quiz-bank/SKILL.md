---
name: quiz-bank
description: Generate or update the A–D quiz question bank and the per-chapter markdown cheatsheets (app/public/data) from the user's published Notion notes and their example questions, chapter by chapter. Use when the user asks to generate, update, or regenerate quiz questions or cheatsheets, or runs /quiz-bank.
---

# quiz-bank

Builds the A–D quiz question bank from published Notion notes, calibrated on the user's own example questions. Read `quiz.config.json` and SPEC.md §2.4 (schema) first. Never use Notion MCP or the Notion API.

## Modes
- `outline`: fetch and split only. Print books → chapters with word counts. Write no questions.
- `style`: (re)build `examples/STYLE.md` from the examples.
- `chapter <bookId>/<chapterId>`: generate one chapter.
- `update` (default): regenerate only chapters whose notes changed. Compare a sha1 of the chapter text with `sourceHash` in the existing file.
- `all`: regenerate everything. Ask for confirmation first.

## Step 1: Get the notes
1. Run `npm run fetch-notes`. It downloads every public link in `sources` (quiz.config.json) to `source/<page-title-slug>.md`, one file per page. If `sources` is empty, ask the user for the published link(s). To add a page, append its URL to `sources` and re-run.
2. If the script fails, try WebFetch on the link.
3. If that also returns too little, ask the user to export the page as Markdown into `source/`.
4. Split into books/chapters with `npm run outline` (uses `chapterPattern`; see Project notes).
5. Make ids from slugified titles: lowercase ASCII, strip Polish diacritics. Never use positions.

## Step 2: Example questions (required)
1. Read everything in `examples/`. If it's empty, **stop and ask the user to paste example questions** from the same classes. Explain that they set the difficulty and style. Don't generate anything without them.
2. If `examples/STYLE.md` doesn't exist, or the examples changed, write it. Cover:
   - typical stem length and phrasing
   - level of detail (dates, numbers, names, exact definitions?)
   - mix of question types (definition, fact recall, application, comparison, "which is NOT…")
   - what the wrong answers typically look like
   - 3 representative examples quoted from the user's files
3. Show STYLE.md to the user and get approval once.
4. For each chapter, use STYLE.md plus the 5–10 examples most relevant to that book/chapter.
5. **Never copy examples. Never test facts that are absent from the notes.**

## Step 3: Write questions (per chapter)
Aim for about `questionsPer1000Words` questions per 1000 words, spread across the whole chapter. Match STYLE.md in difficulty and detail. Write in the notes' language. For each question:
- `stems`: 1–3 phrasings with the same meaning.
- `correct`: 2–4 phrasings of exactly the same answer. They must not be broader, narrower, or partial versions of each other. Use 1 phrasing only if the answer is a bare name/number/term.
- `distractors`: 6–12 options that are plausible to someone who half-knows the material, e.g. near-miss numbers, swapped terms, concepts from neighbouring chapters, common misconceptions. Each must be unambiguously false according to the notes.
- No "all/none of the above", no combined options, no joke options.
- Similar length and grammatical form across correct and wrong options. No length tells.
- Any 1 correct + any 3 distractors must make a valid question with exactly one right answer.
- Also fill `explanation`, `sourceExcerpt` (short, from the notes), `difficulty` 1–3, `status: "ok"`.

## Step 4: Self-review (separate pass, be strict)
Re-read each question against the notes and STYLE.md as a sceptical examiner:
- Drop any distractor that could be argued true.
- Drop any correct phrasing that isn't fully equivalent.
- Drop any option with a length or form tell.
- Fix or drop questions clearly easier or harder than the examples.
- If fewer than 3 distractors or 0 correct phrasings remain, fix the question or set `status: "flagged"`.

## Step 5: Cheatsheet (per chapter, always)
Every chapter with questions also gets a cheatsheet: `app/public/data/cheatsheets/<bookId>/<chapterId>.md`. The app's „📄 Cheatsheet” button shows the cheatsheets of the selected chapters (and exams) as one rendered markdown page. When a chapter's questions are (re)generated or extended, write or update its cheatsheet in the same pass.
- **Form:** convenient, keyword-style, encyclopedically condensed notes in Polish – not an A4-packed print sheet. Short bullets („hasło: wyjaśnienie”), **bold** key terms, tables for comparisons, `> ` blockquote for the one thing to remember. No prose paragraphs longer than 2 sentences.
- **Headings:** start at `##` (sections) and `###` (subsections). Never `#` – the app prints the chapter title itself (check-bank errors on `# `).
- **Content:** only what the chapter's notes say (same source-of-truth rule as questions), complete enough that every question in the chapter can be answered from it. Keep the user's terms (e.g. „przemieszczenie”, „reakcja upozorowana”). Include figures, numbers, study results and illustration content that questions ask about.
- **Exams:** a tag-based exam („Zaliczenia”) may have its own cheatsheet at `cheatsheets/_zaliczenia/<examId>.md` (examId = slug of the tag, see index.json) covering exactly the exam's scope.
- **Notatki AI / uzupełnienie AI chapters:** same rules; say at the top which pages or sources they cover.
- `npm run build-index` sets `cheatsheet: true` on chapters/exams that have a file; check-bank errors on orphan files or flag mismatches and warns about chapters without a cheatsheet.

## Step 6: Write + check
1. Write `app/public/data/bank/<bookId>/<chapterId>.json` with `sourceHash` and its cheatsheet, then run `npm run build-index` to regenerate `app/public/data/index.json`.
2. Run `npm run check-bank` and fix any errors.
3. Report per chapter: number of questions created and flagged, plus 2 sample questions rendered as A–D, and whether the cheatsheet was written or updated.
4. Ask before `git commit && git push`.

## Project notes (learned on first run, 2026-10-21)
- The published page is **one Notion page** where each `# Rozdział N` is a *toggleable heading* holding the chapter's blocks as children. `fetch-notes` renders those children one heading level deeper, so sub-sections inside a chapter come out as `##`/`###`.
- Splitting (`scripts/split-notes.ts`, `splitAll`): every source file is split separately and books with the same id are merged. Any heading h1–h4 matching `chapterPattern` starts a chapter. The pattern has two groups: an optional book prefix and the chapter title, so both layouts work:
  - page 1 (psychologia społeczna): `# “Psychologia Społeczna” Grzyb, Wojciszke` (h1 → book), then `# Rozdział 5` (toggle h1 → chapter);
  - page 2 (historia i współczesność): `## “Psychologia i życie”, Zimbardo. Rozdział 1` (one h2 → book *and* chapter).
  A suffix after the chapter number (e.g. `Rozdział 1, str. 12-19` or `Rozdział 3 – podrozdział 3.2`) is kept in the chapter *title* (shown in the app, so the user sees that only part of the chapter is covered) but not in the id, which stays `rozdzial-1`. `build-index` takes titles from the outline, so renaming a heading in Notion updates the app after `fetch-notes` + `build-index`; set `chapterTitle` in the bank file to the same full title. Any other h1 is a book heading. The first heading of each file (page title) is skipped. Headings that don't match (e.g. `## Ocenianie ludzi` inside Rozdział 5) are plain chapter text.
- `npm run outline` prints books → chapters with word counts, target question counts and the full `sourceHash`. `npm run outline -- --dump <bookId>/<chapterId>` prints one chapter's text. Use these instead of splitting by hand.
- The first bank (rozdzial-5) was written at roughly 25 questions per 1000 words because the notes are dense and the chapter is short; keep new chapters in the same range so the bank stays useful, not at the literal `questionsPer1000Words` default.
- The user's 5 real exam questions (see `examples/`) are also stored in the bank as questions 01–05 of psychologia-spoleczna-grzyb-wojciszke/rozdzial-5, with extra stem/answer phrasings. Keep them when regenerating that chapter. They are the only examples so far, so STYLE.md applies to every book (including Zimbardo and Tavris) until the user adds examples from those classes.
- `npm run check-bank` also warns about *length tells* (correct options on average >1.6× or <0.6× the distractor length). Fix warnings, not only errors.
- **The notes are the only source of truth for facts, but the question text must not mention them.** Every stem, correct answer, distractor and explanation is grounded in `source/notes.md` (`sourceExcerpt` proves it). Still, never write „według notatek” / „zgodnie z notatkami” or any similar phrase in a stem or option: the exam doesn't know the notes exist, so phrase the question as a plain statement of fact. The user asked for this explicitly.
- Headings may abbreviate the chapter (`Rozdz. 13 – …`); the id is normalised to `rozdzial-13`. If a heading names the book differently from an existing one (e.g. `“Psychologia i życie Freud”` vs `“Psychologia i życie”, Zimbardo`), map the stray slug to the real book in `bookAliases` in quiz.config.json instead of creating a new book.
- **Lectures** (third source, page „Wykłady”): the page is the *book* (`wyklady`, title „Wykłady”) and each toggle heading `Wykład N – <temat>` is a chapter (`wyklad-N`). `chapterPattern` matches `Rozdział N`, `Rozdz. N` and `Wykład N`; text before the match that ends with `.`, `:` or `,` is a book title, other leading text (lecture dates rendered as mentions) is dropped. Headings with soft line breaks are joined with „ – ”. Lecture notes are terse and dense (names, experiments, one-line definitions), so ~30–40 questions per 1000 words is normal there.
- **Tags and „Zaliczenia”**: a question may carry `tags: string[]` (e.g. `"wejściówka 1: historia i współczesność"`). `build-index` groups tagged questions into `index.json → exams[]` (one entry per tag, with per-chapter sources), and the app shows them in a separate „Zaliczenia” card, independent of books/lectures. Use tags when the user asks for questions aimed at a specific test: write them into the chapter file of the source they come from (same rules, same `sourceExcerpt` grounding), add the tag, run `build-index`. Tag names are user-facing titles, keep the user's wording verbatim.
- Two lecture pages share the Notion title „Wykłady”, so `sources` entries are objects `{ url, title, id }`: `title` becomes the book title (and `bookAliases` maps its slug to the short `id`), `id` names the file in `source/`. Books: `wyklady-psychologia-spoleczna`, `wyklady-historia-i-wspolczesnosc`.
- **PDF sources** (lecture slides): a `sources` entry `{ "pdf": "<absolute path>", "title": "Prezentacja: …", "id": "prezentacja-…", "chapter": "slajdy 1–N" }`. `fetch-notes` extracts text with `pdftotext -layout` (poppler: `brew install poppler`) into `source/<id>.md` as one chapter. These files are **git-ignored** (`source/prezentacja-*.md`): the repo is public and slides are the lecturer's material. Chapter files of PDF books carry `bookTitle`, which `build-index` uses when the slide text is not present (fresh clone). The PDFs live outside the repo, so only the user's machine can refresh them.
- Fragments marked only by a page range (e.g. `Wychowanie bez porażek, str. 34-63`) are chapters too: `chapterPattern` also matches `str. N-M` and `slajdy N–M`; text before the match ending with `,` is the book title.
- If one book has the same chapter number twice (e.g. two blocks of `Wykład 1` on one day), the second becomes `wyklad-1-cz-2` with title suffix `(cz. 2)`. When the user renumbers lectures in Notion, move existing questions to the new chapter ids (rename file, question ids, update `sourceHash`) instead of regenerating them.
- When several sources are tagged into one exam, check scenario questions across sources: a distractor that is a valid answer under another source's definition (e.g. the slides count "bagatelizowanie" as zaprzeczenie, and intelektualizacja overlaps izolacja) must be removed.
- Generator scripts are scratch files; the JSON in `app/public/data/bank/` is the source of truth. To change existing questions, edit the JSON (keep question order so ids stay stable).
- **Subjects (przedmioty)**: `quiz.config.json → subjects[]` (`{ id, title, books: [bookId…] }`) groups books under headers in the app; purely visual, selection stays per book/chapter. `build-index` copies it to `index.json → subjects` and orders books by subject. **When you add a new book, add its id to the right subject** (`build-index` and `check-bank` warn about books without a subject; they show under „Inne”). Ask the user which subject a new source belongs to if it is not obvious.
- **No "who is the author" questions.** Never make a person's name the answer ("Autorem X jest:", "pojęcie wprowadził:", "wiąże się z nazwiskiem:"). The user's lecturers don't ask that. Put the name in the stem as context and ask about the content instead: what the concept means, what the study showed, when a technique is used.
- **Book excerpts as PDF** (e.g. scanned chapters): same as slides, but use id `ksiazka-<slug>` so the extracted text is git-ignored (`source/ksiazka-*.md`), and give `chapter` as `Rozdział N, str. A–B`. Raw book text is much longer than notes: aim for the same *detail level* as the notes-based books (~40–55 questions per chapter, key concepts + scenario questions from the book's own answer keys), not ~25 per 1000 words. Skip exercises except where the book gives an answer key.
- **Approaches and mechanisms, not anecdotes.** Never ask about the history of a discovery or what happened to people („co zaskoczyło Pawłowa”, how something was discovered, a patient's fate, why someone fell out with someone, who was the first female APA president, who won or missed a Nobel). The user calls these „co się stało pod Legnicą” questions – worthless. A study may serve as the scenario, but the question asks about the concept or mechanism (e.g. „in Pavlov's experiment the keeper's footsteps were: the conditioned stimulus”). Thinkers' ideas and approaches are fine; their biographies are not.
- **No questions about a single study's numeric results.** Never make the answer a percentage, ratio, correlation, count or ranking position from one study („w 7 z 10 przypadków”, „r = 0,81”, „7,8 tygodnia”, „najwyższy prestiż w rankingu CBOS”). The user finds these scientifically worthless. Ask about the mechanism or the conclusion the study supports instead, and keep the number only as context in the stem or explanation. Exceptions: core field knowledge (resting potential, EEG bands, number of spinal nerves) and the few absolutely key dates.
- **Illustrations count – as content, never as the subject.** `fetch-notes` downloads every Notion image to `source/img/` (git-ignored; HEIC is converted to PNG with `sips`) and writes `<!-- img: img/<id>.png -->` under each `[image: …]` line; these comments are excluded from `sourceHash`. Open every image referenced in a chapter and use what it shows (slide text, labels, schemes, study conclusions) as question content, citing „Ilustracja (…): …” in `sourceExcerpt`. In ordinary (text) questions a stem or option must never mention a figure, chart, table, slide or illustration („na ryc.”, „według tab.”, „widoczny na ilustracji”), and never ask to read values off a chart – ask about the concept or conclusion as if there were no picture (`check-bank` rejects such stems unless the question has `image`). Skip image details that contradict the notes.
- **Picture questions** (`image: { src, alt, reveal? }`, paths relative to `app/public/data/`, files in `app/public/data/images/<bookId>/`) are the one place a question may be about a picture. The app hides them unless the user ticks „🖼 Pytania z obrazkami” (off by default); `build-index` writes `imageCount` so the counts follow the toggle. Rules from the user (2026-11-28):
  - Use only real images from the notes (`source/img/`) or slides (render a PDF page with `pdftoppm -r 200`); **never generate or draw images**. Allowed edits: crop, cover labels with the background colour, add a „?” marker, a red ring or a red frame – `scripts/mask-image.py` does exactly this from a JSON spec (Pillow; label boxes can come from macOS Vision OCR).
  - Mask the label being asked about (and the other labels, so the answer is not found by elimination); keep the unmasked crop as `reveal`, shown after answering.
  - The picture must carry knowledge: a biological diagram, cross-section, mechanism scheme, labelled pyramid. Ask what the marked structure is, what it does, what mechanism the scheme shows. Never „who is in the photo”, photos from experiments, portraits or memes.
  - Stems may say „wskazana znakiem „?””, „w czerwonej ramce”, „numer 1 w kółku”; `alt` describes the picture without giving the answer away.
  - Note: images are published with the site (the repo is public), unlike the git-ignored slide text – check with the user before adding slide images from a new source.
- **Unnumbered topic pages** (e.g. Biologiczne podstawy zachowań: „Układ nerwowy” instead of „Wykład 3”): set `chapterLevel: 1` on the source; fetch-notes writes `<!-- chapters: h1 -->` and every h1 becomes a chapter with id = slug of the title. Purely organisational chapters (course plan, literature) get no bank file and therefore do not appear in the app.
- When the user says they are **actively editing** a page, do not regenerate it: restore its `source/*.md` from git (`git checkout -- source/<file>.md`) before committing, and update it later.
- **Semesters**: `quiz.config.json → semesters[]` (`{ id, title, subjects: [subjectId…] }`) is the level above subjects (all current subjects: „Semestr 1”). When adding a new subject, add it to the right semester too; ask the user if unclear.
- **Domains („Dziedziny”)**: `quiz.config.json → domains[]` (`{ id, title, icon, subjects: [subjectId…] }`) is the widest level, switched with pills in the app's top-right corner; each domain has its own colour theme (`:root[data-domain="…"]` in `style.css`). Current: **Psychologia** (all psychology subjects), **Angielski** (`angielski-b2`), **Historia** (empty for now). A new subject must also go into a domain; an exam belongs to the domain of its sources' books (build-index writes `exam.domain`). Each domain remembers its own scope selection in the app.

### "Notatki AI" chapters from page photos
When the user sends photos of book pages they have not taken notes on yet, add the questions as a separate chapter of the existing book with id `<topic>-notatki-ai` and title `<Topic> – notatki AI (Rozdz. N, s. X–Y)`, so it stays distinct from their own, more detailed notes added later. The bank JSON is the only stored copy (no `source/` file; the transcription is third-party text), and `bookTitle` must be set so build-index can place it. AirDrop sometimes delivers 135-byte placeholder `.heic` files (an empty NSKeyedArchiver plist): check sizes first and ask for those pages again.
