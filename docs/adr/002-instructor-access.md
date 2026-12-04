# Team-provisioned instructor access

Status: Accepted

Update (#82): the outside-the-app-only provisioning restriction below is superseded for instructor-sent invitations and verified initial account setup. The one instructor access tier and server-side explicit UID approval remain. See [Instructor setup](../instructor-setup.md). This update records the user-requested development scope; it is not OHSU approval of production hosting or identity policy.

The development app is for authorized OHSU instructors, not public
registration. Replace the earlier signup and Owner/Admin proposal with one
application access tier. The team provisions identities in Supabase Auth and
explicitly approves the stable Auth UID in PostgreSQL. A valid Supabase account
alone grants no app access. The application does not create accounts or assign
permissions.

Account provisioning and revocation happen outside the app. This avoids a
public signup path, an in-app account-management surface, and a race for the
first privileged account. Revocation preserves case attribution. The tradeoff
is a manual provisioning step for each instructor; the procedure and hosted
configuration checks are in [Instructor access](../instructor-access.md).

Supabase Auth is the development identity provider, not a decision to replace
the documented OHSU OIDC production target. The temporary shared demo is
local-only and is not an administrative role.
