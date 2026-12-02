import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../auth/supabase'
import { appFetch } from '../api/http'

export function AddInstructorPage() {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const email = String(new FormData(form).get('email')).trim()
    setBusy(true); setMessage('')
    try {
      const response = await appFetch('/api/instructors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) })
      setMessage(response.ok ? 'Invitation sent. Ask the instructor to check their email and follow the setup link.'
        : response.status === 409 ? 'This email is already listed. Contact the coordinator if setup is incomplete.'
          : 'Could not send an invitation. Contact the coordinator or try again later.')
      if (response.ok) form.reset()
    } catch { setMessage('Could not reach the server. Please try again.') }
    finally { setBusy(false) }
  }
  return <section className="simple-page"><h1>Add an instructor</h1>
    <p>Invite only an authorized OHSU instructor. They must verify their email before receiving access.</p>
    <form className="sign-in-form" onSubmit={invite} aria-busy={busy}>
      <label htmlFor="invite-email">Instructor email</label>
      <input id="invite-email" name="email" type="email" autoComplete="email" required maxLength={254} />
      <button disabled={busy}>{busy ? 'Sending…' : 'Send invitation'}</button>
    </form>{message && <p role="status">{message}</p>}
  </section>
}

export default function InstructorSetupPage() {
  const [verifiedEmail, setVerifiedEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [done, setDone] = useState(false)
  useEffect(() => {
    let active = true
    const subscription = supabase?.auth.onAuthStateChange((_event, session) => {
      if (active) setVerifiedEmail(session?.user.email ?? '')
    }).data.subscription
    async function acceptLink() {
      if (!supabase) return
      const params = new URLSearchParams(window.location.hash.slice(1))
      const access_token = params.get('access_token')
      const refresh_token = params.get('refresh_token')
      // Remove link credentials before any API request or navigation.
      window.history.replaceState(null, '', '/setup-account')
      try {
        if (access_token && refresh_token) {
          const result = await supabase.auth.setSession({ access_token, refresh_token })
          if (result.error) throw result.error
        }
        const { data, error } = await supabase.auth.getUser()
        if (error) throw error
        if (active) setVerifiedEmail(data.user.email ?? '')
      } catch { if (active && access_token) setMessage('This invitation link is invalid or expired. Contact the coordinator.') }
    }
    void acceptLink()
    return () => { active = false; subscription?.unsubscribe() }
  }, [])

  async function setup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy) return
    const data = new FormData(event.currentTarget)
    if (!verifiedEmail) {
      setMessage('If an instructor has invited this email, open the setup link in that inbox. Ask the coordinator if it has not arrived.')
      return
    }
    if (data.get('password') !== data.get('confirm')) { setMessage('Passwords must match.'); return }
    setBusy(true); setMessage('')
    try {
      const response = await appFetch('/api/auth/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: data.get('name'), password: data.get('password') }) })
      if (!response.ok) {
        setMessage(response.status === 403 ? 'A verified, approved invitation is required. Contact the coordinator.' : 'Setup did not complete. Check your password or contact the coordinator.')
        return
      }
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) { setMessage('Account created, but sign-out failed. Please sign out before signing in again.'); return }
      setDone(true)
    } catch { setMessage('Setup is temporarily unavailable. Please try again.') }
    finally { setBusy(false) }
  }
  return <main className="sign-in"><section className="sign-in-panel" aria-labelledby="setup-title">
    <p className="sign-in-eyebrow">OHSU School of Nursing</p><h1 id="setup-title">Set up account</h1>
    {done ? <><p role="status">Your account is ready. Sign in with your new password.</p><Link to="/login">Return to sign in</Link></> : <>
      <p>Access is invitation-only. Open your emailed invitation to verify ownership before choosing a password.</p>
      <form className="sign-in-form" onSubmit={setup} aria-busy={busy}>
        <label htmlFor="setup-email">Email address</label>
        <input id="setup-email" name="email" type="email" autoComplete="email" required readOnly={Boolean(verifiedEmail)} defaultValue={verifiedEmail} key={verifiedEmail} />
        {verifiedEmail && <><label htmlFor="setup-name">Full name</label><input id="setup-name" name="name" autoComplete="name" maxLength={120} required />
          <label htmlFor="setup-password">Password (at least 12 characters)</label><input id="setup-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
          <label htmlFor="setup-confirm">Confirm password</label><input id="setup-confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></>}
        <button disabled={busy || !supabase}>{busy ? 'Creating account…' : verifiedEmail ? 'Create account' : 'Continue'}</button>
      </form><p><Link to="/login">Back to sign in</Link></p></>}
    {message && <p role="alert">{message}</p>}
  </section></main>
}
