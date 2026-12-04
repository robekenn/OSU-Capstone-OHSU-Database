# Requirements

## Problem Statement
Faculty at the OHSU School of Nursing run simulation cases across multiple campuses. Each case is a long document. There is no central place to store them, so faculty cannot easily find a case by course, campus, or learning outcome, tell which copy is current, or reuse a case at another campus.

## Functional Requirements

FR-10 (#82): An approved instructor may invite another authorized instructor by email. The invitee verifies mailbox ownership through Supabase's email link, enters name/password at `/setup-account`, then returns to sign-in. Acceptance: unapproved senders cannot invite; pending identities cannot access cases; only a confirmed Auth identity matching a pending UID and email may activate; duplicate and failed invitations never overwrite existing access. See `server/tests/instructor-setup.test.ts`. This supersedes the outside-the-app-only account provisioning non-goal for invitations and initial setup only, not general account administration or open signup.

### Current implementation (2026-12-04)

FR-1, FR-2, FR-3, FR-6, FR-9 and FR-10 have API implementations. FR-4 is partial: list responses lack campus display. FR-5 is partial: creation accepts outcome links, but there is no standalone mapping editor. FR-7 and FR-8 remain planned; review tables and attachments are not a review workflow or Word import. FR-9 now exports saved versions to PDF and Word; it does not import documents.

| Scope | Regression evidence |
|---|---|
| FR-1 | `server/tests/instructor-access.test.ts`: public health, protected routes, fail-closed identity checks and 401/403 |
| FR-2, FR-5 | `server/tests/case-create.test.ts`, `server/tests/case-filters.test.ts`: draft transaction, typed links, deduplication, rollback |
| FR-3 | `server/tests/case-filters.test.ts`: preservation of old data/links, stale edit rejection and pointer-update rollback |
| FR-4, FR-6 | `client/tests/cases.test.tsx`, `client/tests/case-filters.test.tsx`, `server/tests/case-filters.test.ts` |
| Archive/restore | `server/tests/case-filters.test.ts`: active drafts can be hidden/restored without losing versions; non-draft changes rejected |
| Attachments | `server/tests/attachments.test.ts`, `db/tests/test_case_files.sql`: version links and upload boundaries; storage uses test doubles, not malware scanning |
| FR-9 | `server/tests/case-export.test.ts`, `server/tests/case-export-db.test.ts`, `client/tests/case-export.test.tsx`: authenticated saved-version PDF/Word export |
| FR-10 | `server/tests/instructor-setup.test.ts`, `client/tests/instructor-setup.test.tsx`: invitation-only onboarding and verified activation |

These tests run in CI; hosted Auth/Storage configuration and performance still require separate evidence.
FR-1: Only team-provisioned OHSU instructor accounts can sign in. There is no self-service signup or Owner/Admin hierarchy; every approved instructor has the same application access. Acceptance: a missing or invalid token gets 401 on protected API routes; an authenticated but unapproved identity gets 403. The health check remains public and contains no application data.

FR-2: An author creates a case with a title and template content, saved as a draft. Acceptance: A missing title returns 400 and writes nothing; success writes one case row and one version row in a single transaction.

FR-3: Every edit creates a new version; old versions are never changed. Acceptance: After one edit, the case has exactly one more version, and the old version's content is unchanged.

FR-4: A user sees a list of cases with title, status, campus, and last-updated date. Acceptance: A newly saved case appears in the list, and an empty list shows a message.

FR-5: An author maps a case version to learning outcomes. Acceptance: Mapping a nonexistent outcome fails, and mapping the same outcomes twice does not create a duplicate.

FR-6: A user filters cases by course, campus, and outcome. Acceptance: each filter alone returns only matching cases.

FR-7: An author submits a draft, and a reviewer approves it or requests changes with a comment. Acceptance: only drafts can be submitted; a review records reviewers, decision, comment, and time. Which instructors may review a case, including whether authors may review their own, is open (OQ-2).

FR-8: An author imports a Word document into a new draft. Acceptance: both OHSU sample templates import, and anything that cannot be placed is listed, not dropped.

FR-9: A user exports a case to PDF or Word. Acceptance: the export contains every template section in the original order.

## Non-functional Requirements
NFR-1: The case list and search return in under 10 seconds with 100 cases.

NFR-2: schema.sql runs without errors on an empty PostgreSQL database.

NFR-3: Saving a case takes under 10 seconds. It will be measured on the templates.

## Constraints
C-1: PostgreSQL, Node.js + Express (TypeScript), React + TypeScript.

C-2: Supabase Auth provides sign-in today, with team-provisioned instructor accounts. Whether production sign-in stays on Supabase Auth or moves to OHSU single sign-on (OIDC) is open (OQ-1).

C-3: No real patient data.

C-4: Instructor-only use and no public signup are scope constraints. Partner documents, credentials and identifying data cannot be published as fixtures. Hosting, production identity, licensing and permitted template use require partner/IT decisions the team cannot self-approve.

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
- An Owner/Admin role hierarchy or general in-app account management. Instructor invitations and verified initial setup are the narrow exception under FR-10 (see [Instructor setup](instructor-setup.md)); manual provisioning remains available to the coordinator.

## Open Questions
OQ-1: Where will the app be hosted, and how will production sign-in work? The leading option is Vercel for the web client and Express API, with Supabase for the PostgreSQL database, Auth, and file storage. It is not final, and there is no accepted RFC for it. Still open: whether OHSU IT accepts this setup, and whether production sign-in must use OHSU single sign-on (OIDC). Owner: Kenneth.

OQ-2: Which instructors may review and approve a case, and can an author review their own case? Owner: not assigned.

OQ-3: How many cases, faculty, and campuses should it handle? Owner: Calvin, before NFR-1 is measured.

OQ-4: Are the success-metric targets and non-goals correct? Owner: The team asks Calvin.
