<!-- docs/rfcs/2026-12-01-case-export-libraries.md -->

# RFC: Word and PDF Export Libraries for Case Versions

| Field | Value |
| --- | --- |
| Author | Logan Moskal |
| Date | 2026-12-01 |
| Status | Proposed |
| Decision Date | (fill when decided) |
| Deciders | (who agreed to the outcome) |
| Superseded By | |

## Problem and Context

FR-9 says a faculty member can export a case to PDF or Word, and the export contains every template section in its original order. Issue #58 turns that into a download for any case version, not just the current one, so faculty can share a case or run a simulation from paper. The printout must show blank optional fields as blank lines so it can be filled in by hand, and it must keep saved content that the current template no longer has.

The API runs as a Vercel Function, and the leading hosting option is Vercel + Supabase (requirements OQ-1, not final). Any library we pick has to fit inside a function's bundle size, run time, and response size, and must not send case content to an outside service without approval (AGENTS.md).

The choice is moderately hard to reverse. Once faculty rely on a printout's layout, replacing the generator means re-checking every field type in both formats. The export code is kept behind one interface, so a change would touch two renderer files, not the route or the page.

## Options

### Option A: `docx` for Word and `pdfmake` for PDF, both on the server

The API reads the requested version, turns it into a format-neutral outline that follows the template (`server/src/export/exportModel.ts`), and draws that outline twice: with `docx` 9 for Word and `pdfmake` 0.3 for PDF.

- **Benefits:** Both are pure JavaScript, with no browser binary, native code, or outside service. The endpoint matches the contract in design.md §3.1, so it also works for future callers other than the web page. One outline drives both files, so section order and blank-field rules can't drift between formats. The Word file has real heading styles, which screen readers and Word's navigation pane use.
- **Costs:** Two new server dependencies. Layout is described in code, so changing the look means editing TypeScript, not a stylesheet. pdfmake's server API changed in 0.3, and its published TypeScript types (`@types/pdfmake`) still describe 0.2, so we keep a small type declaration of our own. pdfmake had two server-side CVEs this year, about fetching URLs and local files, fixed in 0.3.6–0.3.14 (pdfmake, 2026; pdfmake, n.d.-a).
- **Right choice when** we want both formats from one endpoint, the same on every browser, with nothing outside the function.

### Option B: `docx` on the server, PDF from the browser's print dialog

Word is built as in Option A. For PDF, the detail page gets a print stylesheet, and the faculty member uses Print → Save as PDF.

- **Benefits:** No PDF library. The print view reuses the detail page, so it stays in step with it.
- **Costs:** It doesn't meet the `GET …/export?format=pdf` contract. Output depends on the browser, paper size, and print settings, so a sim ops specialist can't count on what a colleague prints. Blank fields would have to appear on the detail page's print view even though the page hides them on screen. No PDF can be produced without a person at a browser.
- **Right choice when** a server-side PDF library can't be deployed.

### Option C: HTML to PDF with headless Chromium

Render the case as HTML and print it with Puppeteer and a serverless Chromium build.

- **Benefits:** The most faithful layout, written in HTML and CSS.
- **Costs:** Puppeteer's Chrome download is about 280 MB on Linux, over the 250 MB function limit. A compressed build such as `@sparticuz/chromium` counts toward the bundle and can still need Vercel's beta "large functions" (Vercel, n.d.). Cold starts are slow, and memory use is high. It still needs a separate Word generator.
- **Right choice when** PDF layout fidelity matters more than size and start-up time.

### Option D: Generate Word, then convert to PDF with LibreOffice or a conversion service

Build only the `.docx`, then convert it with LibreOffice (self-hosted, for example in Gotenberg) or a hosted conversion API.

- **Benefits:** One layout. The PDF looks like the Word file.
- **Costs:** LibreOffice can't run in a Vercel Function, so this needs another server or an outside service. Sending case content to an outside service needs approval and a data-flow review (AGENTS.md).
- **Right choice when** the project gets its own container host, or OHSU provides an approved conversion service.

### Option E: Do nothing, or write our own file writers

Faculty copy from the detail page, or we write `.docx` and PDF bytes ourselves.

- **Benefits:** No dependencies.
- **Costs:** Copying from the page fails FR-9. Hand-written writers mean several hundred lines of ZIP, XML, and PDF code for the team, and next year's team, to maintain.
- **Right choice when** never, for this project's size.

## Analysis

| Criterion | A: docx + pdfmake | B: docx + print | C: Chromium | D: convert | E: none / own |
| --- | --- | --- | --- | --- | --- |
| Meets the §3.1 endpoint for both formats | Yes | Word only | Needs Word too | Yes | Own: yes |
| Same output for everyone | Yes | No | Yes | Yes | Yes |
| Fits a standard Vercel Function | Yes | Yes | Large functions only | No | Yes |
| Case content stays inside our deployment | Yes | Yes | Yes | Only if self-hosted | Yes |
| Accessible output | Word yes; PDF untagged | Depends on browser | Tagged PDF possible | Depends | Own: hard |
| Code to maintain | Two renderers over one outline | Renderer + print CSS | Renderer + HTML/CSS | Renderer + service | Most |

**Vercel limits** (Vercel, n.d.): a function's uncompressed bundle may be 250 MB, Hobby functions on fluid compute run for up to 300 s, and a response body over 4.5 MB fails. Measured for Option A, the `docx` package is 8.7 MB on disk, including builds for every module format. A fully filled-in synthetic case renders to Word in about 18 ms, and the file is about 15 KB. pdfmake's size and PDF timing could not be measured when this was written (see Verification). A text-only case should stay far below every limit. Images or attachments in exports would need the size limit checked again.

## Recommendation and Verification Plan

Adopt **Option A**. It meets the endpoint as specified, runs entirely inside the function, and keeps both formats in step because they come from one outline.

What the implementation does (issue #58):

- `GET /api/case-versions/:versionId/export?format=docx|pdf`, behind the same instructor check as every other route. It reads the exact version requested, never stores the file, and returns `404` for a missing version and `500 export_failed` if rendering fails. It only reads, so a failed export can't change the case.
- Every template section and field appears in template order, with the detail page's labels. Blank fields print as write-in lines, empty checkboxes, and empty table rows. Saved content outside the template appears under "Additional content".
- **PDF characters.** The PDF uses Helvetica, one of the 14 fonts built into every PDF reader, so no font files are deployed. Those fonts cover only the Western European (Windows-1252) character set (pdfmake, n.d.-b). Common clinical symbols are spelled out (≥ becomes `>=`, μ becomes µ). Other characters lose their accent or become `?`, and the PDF then says how many characters were affected and points to the Word file. The Word file keeps every character.
- **pdfmake access policies.** The export never needs to fetch anything, so pdfmake is set to refuse every URL and every local path except the built-in font names.
- **Accessibility.** The Word file uses real heading styles. pdfmake doesn't produce tagged PDFs, so the PDF is a print copy, and the Word file is the accessible download.

Verification:

1. `npm install` adds `docx` and `pdfmake` and updates `package-lock.json`. Then lint, typecheck, tests, and build pass (CI).
2. `server/tests/case-export.test.ts` checks the outline, the Word file's paragraphs in order, the PDF definition, and the route's 400/404/500 cases. It also fails if the server's copy of the template differs from the client's. `server/tests/case-export-db.test.ts` (run locally with `TEST_DATABASE_URL`) checks that an older version exports its own content, and that exporting writes nothing.
3. After a preview deploy, the Vercel build output shows the backend function's size, and a PDF export of the full synthetic case returns in well under a second. pdfkit, which pdfmake uses, reads the built-in fonts' metrics from `.afm` files in its own folder at run time. If the deployed PDF export fails because one of those files is missing, the function's file tracing missed them, and they must be added to the deployment.
4. A sim ops specialist prints the PDF of a fully filled-in synthetic case and a blank one, and confirms they can run a simulation from them (issue #58 acceptance).

## Constraints

- Synthetic data only, in tests, fixtures, and demos.
- No outside conversion service without approval and a data-flow review.
- The server keeps its own copy of `caseTemplate.ts`, because the backend is deployed from `server/` alone. A test fails if the copies differ, so a template change must edit both.
- Versions don't store their own title, so an older version is exported under the case's current title.

## Delegation and Validation

Logan Moskal (issue #58 assignee) implements and maintains the renderers. The Quality Owner reviews the pull request against the quality gate. A sim ops specialist validates the printed PDF.

## Decision

Pending team review. Until it is Accepted, this is a recommendation.

## References

pdfmake. (n.d.-a). *Server-side methods* (Version 0.3). Retrieved December 1, 2026, from https://pdfmake.github.io/docs/0.3/getting-started/server-side/methods/

pdfmake. (n.d.-b). *Standard 14 fonts* (Version 0.3). Retrieved December 1, 2026, from https://pdfmake.github.io/docs/0.3/fonts/standard-14-fonts/

pdfmake. (2026). *Changelog* (Version 0.3.14) [Computer software]. https://unpkg.com/pdfmake@0.3.14/CHANGELOG.md

Vercel. (n.d.). *Vercel Functions limits*. Retrieved December 1, 2026, from https://vercel.com/docs/functions/limitations
