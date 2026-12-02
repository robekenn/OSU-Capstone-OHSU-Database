# Invitation-only instructor setup (#82)

Issue #82 supersedes the earlier outside-the-app-only provisioning restriction for this flow. Every approved instructor may invite another authorized instructor; no administrator tier or open registration is introduced.

## Use

1. A signed-in instructor opens **Add instructor** and enters an authorized colleague's email.
2. The API reserves an `app_user` row with `role = 'invited'`, asks Supabase Auth to email an invitation, and binds the returned Auth UID. Pending rows cannot access case APIs or invite anyone.
3. The new instructor can open **Set up account** from sign-in. Before email verification it only directs them to their invitation email; it never publicly reveals whether an email is approved. They must open the emailed link to prove mailbox ownership.
4. The verified invitee chooses their name and a password of at least 12 characters. The server validates the identity with Supabase, requires matching pending UID, confirmed email and email address, updates the password using that user's session, then grants the existing instructor tier. It does not trust user-editable role metadata.
5. Setup signs out locally and offers a return to sign-in. No existing account is overwritten. A repeated completed setup is refused.

## Deployment

- No schema migration: the existing `app_user.role` text column stores a pending enrollment state, not an application access tier. Existing instructor rows are unchanged.
- Set `APP_ORIGIN` to the trusted app origin (including scheme) on the server. Set the existing server-only `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY`; never put it in client configuration. The invite route returns 503 without configuration.
- Configure Supabase SMTP and allow the exact `/setup-account` redirect URL for each approved environment. Keep public signup and anonymous Auth disabled. Do not use production Auth for preview write tests.
- An Auth invite and a PostgreSQL write cannot commit atomically. If a timeout or binding failure occurs, no access is granted, even if email was sent. Contact the coordinator to inspect the Auth identity and application row and safely re-provision; do not automatically adopt an existing Auth account by email. Duplicate pending rows are intentionally not overwritten or auto-resent. Supabase email limits still apply; do not repeatedly click Send.
- Passwords pass only through TLS to Supabase and are never stored in the application database. Do not log request bodies. Invitation tokens are removed from the browser URL and are not sent to application logs.
- Disable invitations by removing server invitation configuration; this does not revoke already active instructors. To revoke a pending invitation, remove its pending approval via the coordinator's existing private procedure. Never delete active identities or case attribution as rollback.

## Verification

`server/tests/instructor-setup.test.ts` covers protected invitation/setup, denial of unapproved senders, duplicate safety, email delivery failure, fixed redirects, verified-email/UID matching, successful activation and password rejection. Existing instructor-access tests remain required. Tests use synthetic Auth responses; they do not prove SMTP delivery or real emailed-link handling. Before enabling this deployment, on an isolated identity/database pair: invite a synthetic inbox, confirm case access is denied until completion, follow the email, set a password, return to sign-in, login, and verify duplicate/unapproved/replayed setup is rejected. Confirm expiry and mobile rendering manually. No hosted settings or live accounts were changed by this PR.
