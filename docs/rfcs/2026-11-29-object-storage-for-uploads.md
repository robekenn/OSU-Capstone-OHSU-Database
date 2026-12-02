<!-- docs/rfcs/2026-10-25-object-storage-for-uploads.md -->

# RFC: Object storage for case file uploads

| Field | Value |
| --- | --- |
| Author | Yifei Zhao |
| Date | 2026-10-25 (draft), 2026-11-24 (revised) |
| Status | Proposed |
| Decision Date | Not decided |
| Deciders | Capstone team (Kenneth Robertson, Logan Moskal, Amit Lad, Yifei Zhao), with project partner sign-off on budget, account ownership, and data use |
| Superseded By | |

## Problem and Context

The OHSU School of Nursing runs simulation cases across several campuses. Each case is a long Word or PDF document with no central home, so faculty have trouble finding a case or telling which copy is current ([requirements.md](../requirements.md), Problem Statement). Our capstone project, the OHSU Simulation Case Database, is a React client and an Express API over PostgreSQL, deployed on Vercel with Supabase for the database and sign-in ([design.md](../design.md) §6). Only OHSU instructors use it (requirements.md, Non-goals).

This RFC is about where the bytes of uploaded files live. Instructors attach chart pages, labs, images, and debriefing slides to a case ([PR #68](https://github.com/robekenn/OSU-Capstone-OHSU-Database/pull/68)), and FR-8 adds Word import. Old versions never change (FR-3), so a file has to stay downloadable from the version it was attached to.

On 2026-11-17 the team shipped attachments (#63) on a private Supabase Storage bucket called `case-files`. design.md §3.3 calls this an interim decision that "does not accept the object-storage RFC and does not approve uploading real partner files." design.md §9, Open Question 4, asks which storage, scanner, and retention rules apply in production.

Right now the choice is cheap to undo. Server code reaches storage only through the `FileStorage` interface in [`server/src/attachments/storage.ts`](../../server/src/attachments/storage.ts), and each object has a random key saved in `case_file.storage_key` ([migration 003](../../db/migrations/003_case_attachments.sql)). Switching providers takes one adapter and a copy by key. That changes once real partner files arrive in volume, since each copy then needs checks and a privacy review, or once code skips the interface.

We need to decide this term. The success metric asks for 50 faculty-entered cases by the end of term 3 (requirements.md), and real files can't be uploaded until production storage and a scanner are approved (design.md §3.3). If we do nothing, the interim bucket turns into production by default, on a free-tier account whose owner nobody has written down ([risks.md](../risks.md) E-2).

## Options

### Option A: Keep the private Supabase Storage bucket

Only the API has the secret key. The browser gets a two-hour signed upload link, a lifetime Supabase fixes [13], and a 60-second download link (`DOWNLOAD_LINK_SECONDS` in [`server/src/routes/attachments.ts`](../../server/src/routes/attachments.ts)).

Cost: no new vendor or code. The Free plan includes 1 GB of files, caps each file at 50 MB, and pauses projects after a week of inactivity. Pro is $25/month with 100 GB included, then $0.0213/GB [1][2]. Supabase Storage has no object versioning, so deleted objects cannot be restored [3], and database backups leave Storage objects out [4].

Right choice for development and demos now. For production it fits only if OHSU accepts Vercel + Supabase (requirements OQ-1), someone pays for Pro, and the partner accepts delete protection built into our app, since Supabase itself can't restore a deleted file.

### Option B: Amazon S3 private bucket behind a new adapter

We would write an S3 version of `FileStorage`, turn on Block Public Access and Versioning, and copy existing objects by `storage_key`.

Cost: a second vendor and set of secrets, plus time to learn IAM and the SDK. S3 bills storage per GB-month, and each object version counts as a full object [5][6]. The per-GB rate depends on region and storage class and is listed on the pricing page [6]. New AWS customers get up to $200 in credits that expire after 12 months [6].

Right choice for production once a named owner holds and pays for the AWS account and OHSU allows case content on a third-party cloud. Kenneth's hosting RFC draft ([RFC-Draft-Kenneth_Robertson.md](RFC-Draft-Kenneth_Robertson.md)) already assumes a private S3 bucket under AWS hosting.

### Option C: OHSU institutional storage

Files would go to a system OHSU IT runs, through a new adapter. Nobody on the team knows whether OHSU has an approved storage service or what API it offers, and the contact for OHSU IT is not recorded (risks.md E-1).

Cost: unknown until OHSU names a system. Expect a new adapter, a network path from Vercel that OHSU may refuse, and waits on OHSU staff.

Right choice when OHSU requires partner documents to stay on systems it controls. Kenneth owns OQ-1, so the question joins the hosting and SSO request ([risks.md](../risks.md) E-1). If OHSU names a system, C replaces A and B. If OHSU has no such rule, C drops out.

I left out other commercial stores (R2, Google Cloud Storage, Azure Blob), since nobody asked for them and each adds a vendor.

### Option D: Store file bytes in PostgreSQL

Each file would sit in a `bytea` column next to its `case_file` row [7].

Cost: every byte goes through the API on Vercel. Vercel functions accept request bodies up to 4.5 MB by default (20 MiB in beta) and return non-streamed responses up to 4.5 MB [8], both under the 25 MB file limit in §3.3. Files would also use up the Free plan's 500 MB database quota [2].

Right choice when files stay well under 4.5 MB and one shared backup matters most. design.md §3.3 already says "binary files do not belong in PostgreSQL."

### Option E: Do nothing

Files stay in Teams or shared drives, linked from the case at most.

Cost: nothing ties a file to a version (FR-3), access depends on folder sharing, and the PR #68 feature sits unused.

Right choice if the partner rules attachments out of scope.

## Analysis

| | A: Supabase (current) | B: Amazon S3 | C: OHSU storage | D: PostgreSQL | E: Do nothing |
| --- | --- | --- | --- | --- | --- |
| Cost | $0 on Free (1 GB), $25/mo Pro (100 GB) [2] | Per GB-month plus requests, each version billed in full [5][6] | Unknown | Uses the 500 MB Free database quota [2] | $0 |
| Maintainability | Current code, one vendor for DB, Auth, files | New adapter, IAM, second vendor | New adapter, access depends on OHSU | No storage code, larger DB and backups | Nothing to maintain, feature lost |
| Performance | Browser uploads directly via signed URL | Same pattern via presigned URL | Unknown, network path from Vercel unclear | Bytes pass through Vercel functions, over 4.5 MB fails by default [8] | n/a |
| Security and access | Private bucket, API-only secret key, 60 s download links, only the server-held key bypasses RLS [9] | Block Public Access, default SSE-S3 encryption [10][11] | OHSU-controlled | Same as DB access | Folder sharing only |
| Recovery | No versioning, deletes permanent [3], not in DB backups [4] | Versioning keeps deleted and overwritten objects [5] | Unknown | Covered by DB backups | Depends on drive |
| Migration from today | None | Copy by `storage_key` | Copy by `storage_key` | Copy into rows | Remove feature |

Security barely separates the options. Most upload controls OWASP recommends [12] are in our code and move with us to any provider: an extension allowlist, type detection from the bytes, refusal of macro-enabled Office files, random keys, a 25 MB cap, and forced-download links. Each has a named test in [`server/tests/attachments.test.ts`](../../server/tests/attachments.test.ts) or [`attachment-rules.test.ts`](../../server/tests/attachment-rules.test.ts). Antivirus scanning [12] is missing under every option and needs an approved outside service (design.md §3.3, AGENTS.md).

Recovery is where A and B differ. Supabase deletes objects permanently [3], and its backups don't include them [4]. Our code works around this. Removing an attachment only unlinks it (test "removing a file unlinks it from the current version only and deletes nothing stored"). That does nothing against someone with the secret key or dashboard access, and risks.md E-2 says nobody has recorded who has it. With S3 Versioning, the same delete would leave a delete marker we could undo [5]. How much that matters depends on retention rules (OQ-4) the partner hasn't given us.

At our scale, storage costs close to nothing on A or B. What worries me is the Free plan pausing a project after a week without activity [2], which is fine for demos and bad for faculty who log in once a month. Pro removes the pause [2].

Performance rules out D. In A and B the browser sends bytes straight to storage, never in a Vercel request or response body. D pushes them through the API, where the 4.5 MB default and the 20 MiB beta [8] both reject files our 25 MB rule allows. OWASP also warns that files in a database mean performance problems and bigger backups [12].

The `FileStorage` interface keeps A to B cheap, as long as there are few files (migration 003 stores a `sha256` for each one).

Technically, A and B both work. What's open is money and permission. The repository records no budget or payer for any hosted service, and risks.md E-2 lists the Vercel and Supabase account owners as not recorded. Whether OHSU lets real case content sit on a third-party cloud is also open (risks.md E-1). I have no data on file counts, so this assumes the tens to low hundreds of cases in the success metrics.

## Recommendation and Verification Plan

I recommend Option B, Amazon S3, for production, with the private Supabase bucket (Option A) kept as the interim store for development and demos. S3 Versioning can bring back a deleted or overwritten file [5], which Supabase cannot [3]. An AWS account can also be handed to an OHSU owner without depending on a free plan that pauses [2]. This RFC covers storage only. Hosting and sign-in stay with Kenneth's hosting RFC and OQ-1, and the S3 choice fits the AWS option there.

The move happens through `FileStorage`. We write an S3 adapter, copy every object by `case_file.storage_key`, check each copy against its stored `sha256`, and switch the server's configuration. Each environment keeps its own project or bucket, as [instructor-access.md](../instructor-access.md) already asks for Auth.

Two preconditions come first. Someone at OHSU has to be named as the payer and owner of the AWS account, and OHSU has to confirm in writing that real case content may be stored on a third-party cloud. An approved malware scanner must also be in place before any real partner file goes up. If OHSU requires its own storage, C replaces B. If OHSU accepts Supabase and pays for Pro, A can stay.

| # | Check | How it detects failure | Status |
| --- | --- | --- | --- |
| 1 | Anonymous request to a stored object | Must return an error. Any 200 means the bucket is public | Planned, before the first real file |
| 2 | Download link reused after 60 seconds | Must fail. Success means link lifetime is wrong | Covered in part by `attachment-storage.test.ts` ("download links are short-lived"). Manual check planned |
| 3 | Renamed macro-enabled `.docm` uploaded as `.docx` | Must be refused. Acceptance means type detection broke | Test in `attachment-rules.test.ts` |
| 4 | Remove an attachment, then open the previous version | File must still download. A 404 means a hard delete happened | Test in `attachments.test.ts` |
| 5 | Migration dry run: copy all objects by `storage_key` to a test bucket | Object count and every SHA-256 must match `case_file`. Any mismatch blocks cutover | Planned. Required before cutover to B or C |
| 6 | Code search for direct storage calls outside `storage.ts` | Any hit means the interface is bypassed and migration cost has grown | Run in review for every storage PR |
| 7 | Restore drill | Recover a deleted test object from a versioned S3 bucket. Failure means Versioning is off | Planned with the S3 adapter |

The decision worked if checks 1 to 7 pass against the S3 bucket before cutover, and the payer, the account owner, OHSU's data permission, and the scanner approval are all recorded first.

## Constraints

Data use: the app holds teaching cases for OHSU instructors only, and student accounts are a non-goal (requirements.md). C-3 forbids real patient data, and design.md §7 prohibits identifiable learner, faculty, and staff information. Until OHSU gives permission, every file stays synthetic and every check above runs on fictional files (README). Supabase sells HIPAA support only as a paid add-on on its Team and Enterprise plans [2], so if OHSU classifies any file content as protected health information, A and D on our current plan are ruled out.

Confidentiality: partner documents can't go into the public repository or to unapproved external services (design.md §3.3), and AGENTS.md requires approval before adding any outside service. So the recommendation depends on approving a scanner, and Option B adds a third party the partner must approve.

IP: the case documents belong to OHSU, and risks.md E-4 notes that nobody has written down how we may use the partner templates. Until someone does, no real template goes into any bucket, import testing for FR-8 included.

Licensing and terms: the repository's license is still undecided (design.md §9, Q8). It doesn't limit this decision today, because the Supabase adapter calls the HTTP API with plain `fetch` and bundles no SDK. An S3 adapter would add the AWS SDK for JavaScript, which is Apache-2.0 [14]. Provider terms matter more. Nobody has recorded who owns the Vercel and Supabase accounts (risks.md E-2), and no budget is recorded anywhere, so a named payer and owner is a precondition on the recommendation.

## Delegation and Validation

What I handed to AI tools: for the draft, an AI assistant explained S3 concepts and helped organize sections. For this final, an AI assistant drafted most of the revised text from my draft, the peer and instructor feedback, and the repository. It also found the documentation cited here. No partner documents or credentials went to the tool.

Checks that made this reasonable: I reviewed the repository files the text cites and opened each outside source to confirm its numbers. CI runs lint, typecheck, tests, and a secret scan on each PR, and each PR needs a teammate's approval (design.md §6 and §7).

Where I will validate it myself, and why: before any switch to S3, I will check the points that are costly to undo.

- Permissions and bucket privacy, since a leaked key or public bucket exposes every file. I will confirm the S3 credentials stay on the server and run check 1 on both buckets.
- Deletes, since a hard delete loses a version's file. I will run the attachment tests against the S3 adapter and the restore drill (check 7).
- The migration copy, because losing files is the worst way a switch can fail. I will run the dry run (check 5) before cutover.

## Decision

Status: Proposed. The team has not accepted this RFC. Logan Moskal recorded the interim Supabase bucket on 2026-11-17 in design.md §3.3 (#63). The team decides by majority vote (AGENTS.md) once the partner answers the budget, ownership, and data-use questions (OQ-1, design.md §9 Q4). This section will record the outcome, date, and chair then.

## References

1. Supabase. "Storage upload limits." https://supabase.com/docs/guides/storage/uploads/file-limits
2. Supabase. "Pricing." https://supabase.com/pricing (accessed 2026-11-24)
3. Supabase. "S3 Compatibility." https://supabase.com/docs/guides/storage/s3/compatibility
4. Supabase. "Database Backups." https://supabase.com/docs/guides/platform/backups
5. Amazon Web Services. "Retaining multiple versions of objects with S3 Versioning." https://docs.aws.amazon.com/AmazonS3/latest/userguide/Versioning.html
6. Amazon Web Services. "Amazon S3 Pricing." https://aws.amazon.com/s3/pricing/ (accessed 2026-11-24)
7. PostgreSQL Global Development Group. "8.4. Binary Data Types." https://www.postgresql.org/docs/current/datatype-binary.html
8. Vercel. "Vercel Functions Limits." https://vercel.com/docs/functions/limitations
9. Supabase. "Storage Access Control." https://supabase.com/docs/guides/storage/security/access-control
10. Amazon Web Services. "Blocking public access to your Amazon S3 storage." https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html
11. Amazon Web Services. "Default encryption FAQ." https://docs.aws.amazon.com/AmazonS3/latest/userguide/default-encryption-faq.html
12. OWASP. "File Upload Cheat Sheet." https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
13. Supabase. "createSignedUploadUrl." https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl
14. AWS. "aws-sdk-js-v3 LICENSE (Apache-2.0)." https://github.com/aws/aws-sdk-js-v3/blob/main/LICENSE
