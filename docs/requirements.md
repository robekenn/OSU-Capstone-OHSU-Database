# Requirements

## Problem Statement
Faculty at the OHSU School of Nursing run simulation cases across multiple campuses. Each case is a long document. There is no central place to store them, so faculty cannot easily find a case by course, campus, or learning outcome, tell which copy is current, or reuse a case at another campus.

## Functional Requirements

### Current implementation (2026-12-01)

**Done** means built and covered by the named test. **Partial** means part of it works and the gap is stated. **Not started** means no application code exists. All tests below run in CI. Hosted Auth and Storage configuration and hosted performance still need separate evidence.

| Requirement | Status | Evidence |
|---|---|---|
| FR-1 Instructor sign-in | Done | `server/tests/instructor-access.test.ts`: public health, protected routes, fail-closed identity checks, 401/403 |
| FR-2 Create a draft | Done | `server/tests/case-create.test.ts`, `db/tests/test_cases_and_versions.sql`: draft transaction, typed links, deduplication, rollback |
| FR-3 Edit as new version | Done | `server/tests/case-filters.test.ts`: old data and links preserved, stale edit rejected, pointer-update rollback |
| FR-4 Case list | Partial | `client/tests/cases.test.tsx`, `server/tests/case-filters.test.ts`. Campus is a filter but not a list column, and there is no pagination |
| FR-5 Outcome mapping | Partial | `db/tests/test_outcome_mapping.sql`, `server/tests/case-filters.test.ts`. Outcomes can be typed at creation and carry forward; there is no editor to change them later |
| FR-6 Filters | Done | `server/tests/case-filters.test.ts`, `client/tests/case-filters.test.tsx`, `db/tests/test_filters.sql` |
| FR-7 Submit and review | Partial | `db/tests/test_reviews_users_tags.sql`. The database stores reviews; there is no API route or screen |
| FR-8 Word import | Not started | None |
| FR-9 Export | Not started | None |
| FR-10 Attachments | Partial | `server/tests/attachments.test.ts`, `server/tests/attachment-rules.test.ts`, `server/tests/attachment-storage.test.ts`, `client/tests/attachments.test.tsx`, `db/tests/test_case_files.sql` |
| FR-11 Archive and restore | Done | `server/tests/case-filters.test.ts`, `client/tests/case-detail.test.tsx` |
| FR-12 Read a case | Done | `server/tests/case-detail.test.ts`, `client/tests/case-detail.test.tsx`, `client/tests/case-sections.test.tsx` |

Review tables and attachments are not a review workflow or document conversion.

FR-1: Only team-provisioned OHSU instructor accounts can sign in. There is no self-service signup or Owner/Admin hierarchy; every approved instructor has the same application access. Acceptance: a missing or invalid token gets 401 on protected API routes; an authenticated but unapproved identity gets 403. The health check remains public and contains no application data.

FR-2: An author creates a case with a title and template content, saved as a draft. The author can also name a campus, courses and outcomes, which are linked to the case. Acceptance: A missing title returns 400 and writes nothing; success writes one case row and one version row in a single transaction. A campus without a course, or a course without a campus, returns 400 and writes nothing.

FR-3: Every edit creates a new version; old versions are never changed. Acceptance: After one edit, the case has exactly one more version, and the old version's content is unchanged. An edit based on a version that is no longer current returns 409, and only drafts can be edited.

FR-4: A user sees a list of cases with title, status, and last-updated date, and can narrow it with the filters in FR-6. Acceptance: A newly saved case appears in the list, and an empty list shows a message.

FR-5: An author maps a case version to learning outcomes. Acceptance: Mapping a nonexistent outcome fails, and mapping the same outcomes twice does not create a duplicate.

FR-6: A user filters cases by course, campus, and outcome. Acceptance: each filter alone returns only matching cases.

FR-7: An author submits a draft, and a reviewer approves it or requests changes with a comment. Acceptance: only drafts can be submitted; a review records reviewers, decision, comment, and time. Which instructors may review a case, including whether authors may review their own, is open (OQ-2).

FR-8: An author imports a Word document into a new draft. Acceptance: both OHSU sample templates import, and anything that cannot be placed is listed, not dropped.

FR-9: A user exports a case to PDF or Word. Acceptance: the export contains every template section in the original order.

FR-10: An author attaches files to the current draft version of a case, and any instructor can download the files of any version. Acceptance: only PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx), PNG and JPEG files of at most 25 MB are accepted. A file whose contents do not match its type, a macro-enabled Office file, or a corrupted upload (checksum mismatch) is refused and nothing is stored. Only a draft that is the current version can gain or lose files. Removing a file unlinks it from the current version only; older versions still list and download it.

FR-11: An author archives a draft case and restores an archived case. Acceptance: an archived case no longer appears in the default list, still opens with its versions and files, and reappears after restoring. A case that is not a draft cannot be archived.

FR-12: A user opens a case to read its current version in the template's section order, including any saved content outside the current template. Acceptance: nothing saved is hidden or rewritten; a missing case returns 404 and a malformed id returns 400.

## Non-functional Requirements
NFR-1: The case list and search return in under 10 seconds with 100 cases.
Status: tested in CI against a disposable database (`server/tests/case-filters.test.ts`); not measured on the hosted deployment.

NFR-2: schema.sql runs without errors on an empty PostgreSQL database.
Status: Done. CI job "Database schema and tests" runs `db/test.sh` on every pull request.

NFR-3: Saving a case takes under 10 seconds. It will be measured on the templates.
Status: Not measured.

NFR-4: Every page meets WCAG 2.1 AA for text and border contrast in light and dark themes, can be used by keyboard, and does not use color alone to show state.
Status: Partial. Contrast is enforced in CI by `client/tests/theme.test.ts`; keyboard use and non-color state are not yet tested automatically.

NFR-5: The repository and every demo, fixture and test use synthetic data only. Acceptance: CI fails if a `.env` file, key or `secrets/` file is tracked, or if a secret appears anywhere in the Git history.
Status: Done. CI job "Secrets and sensitive files".

## Constraints
These are limits the team did not choose. Technology the team chose is recorded in `docs/rfcs/` and `docs/adr/`, not here.

C-1: No real patient, learner, faculty or standardized-patient data may be stored, committed or shared with AI tools. Partner sample cases are fictional.

C-2: Production hosting and sign-in must be acceptable to OHSU IT. Until that is decided, the app runs on a Vercel + Supabase deployment with synthetic data only, and OHSU single sign-on (OIDC) may be required later (OQ-1). The team cannot self-approve this.

C-3: The repository is public. Partner-owned documents, OHSU internal hostnames, credentials and production data cannot be committed. No license has been chosen, so no reuse rights are granted yet.

C-4: Use of the partner's templates and any real case content requires partner permission, which is not yet recorded (risks E-4). The team cannot self-approve it.

C-5: The free tiers of the current hosts limit uploads. Vercel request bodies are too small for case files, so file bytes go directly to storage with signed links, and Supabase caps files at 50 MB (the app allows 25 MB).

C-6: Only OHSU instructors use the app, and there is no public signup. Accounts are provisioned by the team outside the app.

## Success Metrics
These existing targets are proposed, not recorded partner commitments or measured results. Confirm them before collection; record any later change rather than selecting targets to fit results.

- Faculty have entered at least 50 cases by the end of term 3.
- Faculty from at least 2 campuses have signed in.
- Finding a known case by course and outcome takes 30 seconds in a test with 3 faculty.

| Metric | Proposed collection and start | Success/failure decision |
|---|---|---|
| 50 faculty-entered cases by term 3 end | Approved aggregate count, excluding synthetic/demo/duplicate cases; start after real-content permission and counting rules are agreed | At least 50 supports adoption; otherwise review access/workflow barriers with the partner |
| Instructors from 2 campuses sign in | Approved participant roster and witnessed sessions, starting at first winter faculty session; do not infer user campus from case links | At least 2 campuses supports reach; otherwise recruit the missing campus through the partner |
| Known-case search within 30 seconds for 3 faculty | Timed synthetic task sheet recording correct case and elapsed time, starting at the first winter session before final release; no names/recordings in Git | Each of 3 finds the correct case without coaching within 30 seconds; any failure triggers revision and a fresh-task retest |

No measurements or analytics pipeline are claimed. NFR-1 and NFR-3 require a documented fixture, environment, timing method and results before being marked met.

## Non-goals
- Co-editing one case simultaneously.
- Mobile App.
- AI-generated cases or AI-assisted entry.
- Migrating every case in history.
- Student or learner accounts, and any student-facing use of the app. Users are OHSU instructors only.
- An Owner/Admin role hierarchy or in-app account management. Instructors are provisioned outside the app (see [Instructor access](instructor-access.md)).

## Open Questions
OQ-1: Where will the app be hosted, and how will production sign-in work? The leading option is Vercel for the web client and Express API, with Supabase for the PostgreSQL database, Auth, and file storage. It is not final, and there is no accepted RFC for it. Still open: whether OHSU IT accepts this setup, and whether production sign-in must use OHSU single sign-on (OIDC). Owner: Kenneth.

OQ-2: Which instructors may review and approve a case, and can an author review their own case? Owner: not assigned.

OQ-3: How many cases, faculty, and campuses should it handle? Owner: Calvin, before NFR-1 is measured.

OQ-4: Are the success-metric targets and non-goals correct? Owner: The team asks Calvin.
