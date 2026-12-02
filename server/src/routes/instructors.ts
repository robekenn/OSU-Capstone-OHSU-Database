import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../db.js'
import { requireIdentity, requireInstructor } from '../auth.js'

const emailBody = z.strictObject({ email: z.email().max(254).transform(value => value.trim().toLowerCase()) })
const setupBody = z.strictObject({ name: z.string().trim().min(1).max(120), password: z.string().min(12).max(128) })
const invitedUser = z.object({ id: z.uuid(), email: z.email() })

export function instructorsRouter() {
  const router = Router()
  router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next() })

  router.post('/instructors', requireInstructor, async (req, res, next) => {
    const body = emailBody.safeParse(req.body)
    if (!body.success) { res.status(400).json({ error: 'invalid_email' }); return }
    // Fixed deployment configuration, never an untrusted Host header or client redirect.
    const url = process.env.SUPABASE_URL ?? process.env.VITE_PUBLIC_SUPABASE_URL
    const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY
    const site = process.env.APP_ORIGIN
    if (!url || !secret || !site) { res.status(503).json({ error: 'invitations_unavailable' }); return }
    const email = body.data.email
    try {
      // Reserve first. Conflicts never overwrite an existing approval or identity.
      const reserved = await pool.query<{ id: number }>(
        `INSERT INTO app_user (name, email, role) VALUES ('Pending invitation', $1, 'invited')
         ON CONFLICT (email) DO NOTHING RETURNING id`, [email])
      if (!reserved.rows[0]) { res.status(409).json({ error: 'account_already_listed' }); return }
      const id = reserved.rows[0].id
      try {
        const redirect = new URL('/setup-account', site).toString()
        const endpoint = new URL('/auth/v1/invite', url)
        endpoint.searchParams.set('redirect_to', redirect)
        const response = await fetch(endpoint, {
          method: 'POST', headers: { apikey: secret, Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, data: {} }),
          signal: AbortSignal.timeout(10000), redirect: 'error',
        })
        if (!response.ok) throw new Error('Invitation failed')
        const payload: unknown = await response.json()
        const wrapped = z.object({ user: invitedUser }).safeParse(payload)
        const user = wrapped.success ? wrapped.data.user : invitedUser.parse(payload)
        if (user.email.toLowerCase() !== email) throw new Error('Identity mismatch')
        await pool.query("UPDATE app_user SET oidc_subject = $1 WHERE id = $2 AND role = 'invited'", [user.id, id])
        res.status(201).json({ status: 'invited' })
      } catch {
        // An ambiguous Auth timeout may have sent mail. Its identity remains unapproved.
        await pool.query("DELETE FROM app_user WHERE id = $1 AND role = 'invited' AND oidc_subject IS NULL", [id])
        res.status(503).json({ error: 'invitation_failed_contact_coordinator' })
      }
    } catch (error) { next(error) }
  })

  router.post('/auth/setup', requireIdentity, async (req, res, next) => {
    const body = setupBody.safeParse(req.body)
    if (!body.success) { res.status(400).json({ error: 'invalid_setup' }); return }
    const user = res.locals.identity as { id: string; email?: string; email_confirmed_at?: string }
    if (!user.email || !user.email_confirmed_at) { res.status(403).json({ error: 'verified_invitation_required' }); return }
    try {
      const result = await pool.query<{ id: number }>(
        "SELECT id FROM app_user WHERE oidc_subject = $1 AND email = $2 AND role = 'invited'",
        [user.id, user.email.toLowerCase()])
      if (!result.rows[0]) { res.status(403).json({ error: 'verified_invitation_required' }); return }
      const url = process.env.SUPABASE_URL ?? process.env.VITE_PUBLIC_SUPABASE_URL
      const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? process.env.VITE_PUBLIC_SUPABASE_ANON_KEY
      const response = await fetch(new URL('/auth/v1/user', url!), {
        method: 'PUT', headers: { apikey: key!, Authorization: `Bearer ${res.locals.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: body.data.password }), signal: AbortSignal.timeout(10000), redirect: 'error',
      })
      if (!response.ok) { res.status(400).json({ error: 'password_update_failed' }); return }
      const activated = await pool.query(
        "UPDATE app_user SET name = $1, role = 'instructor' WHERE id = $2 AND role = 'invited' RETURNING id",
        [body.data.name, result.rows[0].id])
      if (!activated.rows[0]) { res.status(409).json({ error: 'setup_already_completed' }); return }
      res.status(200).json({ status: 'ready' })
    } catch (error) { next(error) }
  })
  return router
}
