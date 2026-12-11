# MCQ Test Builder

Turn a PDF of questions into a question-by-question MCQ test with an answer key, a timer, a custom marking scheme, and a detailed result review. It runs entirely in the browser: PDFs are parsed client-side with pdf.js, and data is kept in `localStorage`. There is no backend.

```bash
npm install
npm run dev        # http://localhost:3000
```

## Flow

1. **Import**: upload a question PDF, or paste text. You can also add an answer key as a PDF, as pasted text, or from inside the question PDF.
2. **Review and edit**: fix anything the parser got wrong. You can set the correct option by clicking its letter, add or remove options and questions, add explanations, and filter to "No answer" or "Issues".
3. **Configure**:
   - timed or untimed, with preset or custom minutes
   - marking scheme (+correct / −incorrect / unattempted), with JEE/NEET, UPSC and no-negative presets
   - how many questions to use, first N or a random N
   - shuffle questions and/or options
   - use only questions that have a key
   - practice mode, which gives instant feedback
4. **Test**: one question at a time, with a question palette that shows answered, not answered, not visited, marked for review, and answered & marked. You can clear a response and mark questions for review. Keyboard: A–F / 1–6 answer, ← → move, M mark. Timed tests auto-submit when time runs out. The attempt is saved continuously, so a refresh or a closed tab can be resumed from Home.
5. **Results**: score / max, percentage, accuracy, time taken, average time per question, and counts of attempted, correct, incorrect and not attempted questions. The per-question review shows your answer, the correct answer, the marks for that question, the time spent and the explanation, and can be filtered. You can **Retake** the test or **Practice missed** (only the incorrect and unattempted questions).

## Supported formats

**Questions:** `1.` `1)` `Q1.` `Q.1` `Question 1`. The numbers should be sequential.
**Options:** `(a)` `(A)` `a)` `A)` `A.` `(1)` `1)` `[a]`. Options can be inline (`(a) x (b) y`) or one per line.
**Inline answers:** `Answer: B`, `Ans. (c)`, `Correct option: 2`. `Explanation:` / `Solution:` text is kept and shown in the results.
**Answer key:** `1-B 2-C`, `1. (b)`, `Q3: 4`, `5 (2)`. It can also be a table with a row of question numbers followed by a row of answers. A trailing "Answer Key" section in the question PDF is detected automatically.

Statements numbered inside a question (`1. … 2. …` before the options) are not mistaken for new questions.

## Limitations

- Scanned (image-only) PDFs contain no text. Run OCR on them first, or paste the text.
- Diagrams, images and equations rendered as graphics are not extracted.
- Parsing is heuristic, so always skim the editor after importing.
- Data lives in this browser's `localStorage`. Clearing site data deletes it.

## Code map

- `src/lib/pdf.ts`: pdf.js text extraction. It rebuilds lines from the positioned text items.
- `src/lib/parser.ts`: splits questions and options, extracts inline answers and explanations, and parses answer keys.
- `src/lib/exam.ts`: attempt creation (subset, shuffle), palette status, and scoring.
- `src/lib/store.ts`: a `localStorage` store exposed through `useSyncExternalStore`.
- `src/components/*`: hash-routed views (`#/import`, `#/edit/:id`, `#/config/:id`, `#/test/:id`, `#/result/:id`).
