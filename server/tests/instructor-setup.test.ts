import request from 'supertest'
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
const { query, remote } = vi.hoisted(() => ({ query: vi.fn(), remote: vi.fn() }))
vi.mock('../src/db.js', () => ({ pool: { query }, withTransaction: vi.fn() }))
import { createApp } from '../src/app.js'
const app = createApp()
const id = 'b3c743ae-fb5e-4626-a1a0-f284a779cc9f'
const email = 'synthetic@example.test'
beforeEach(() => {
  query.mockReset(); remote.mockReset()
  vi.stubGlobal('fetch', remote)
  vi.stubEnv('SUPABASE_URL', 'https://identity.example.test')
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'synthetic-placeholder')
  vi.stubEnv('SUPABASE_SECRET_KEY', 'synthetic-server-placeholder')
  vi.stubEnv('APP_ORIGIN', 'https://app.example.test')
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
function verified() { remote.mockResolvedValueOnce(Response.json({ id, email, email_confirmed_at: '2026-12-01T00:00:00Z' })) }
function invite() { return request(app).post('/api/instructors').set('Authorization', 'Bearer synthetic').send({ email }) }
function setup() { return request(app).post('/api/auth/setup').set('Authorization', 'Bearer synthetic').send({ name: 'Synthetic Instructor', password: 'synthetic-passphrase' }) }
test('invitation and setup require identity; no public email enumeration', async () => {
  expect((await request(app).post('/api/instructors').send({ email })).status).toBe(401)
  expect((await request(app).post('/api/auth/setup').send({ email })).status).toBe(401)
  expect(remote).not.toHaveBeenCalled(); expect(query).not.toHaveBeenCalled()
})
test('an unapproved identity cannot invite others', async () => {
  verified(); query.mockResolvedValueOnce({ rows: [] })
  expect((await invite()).status).toBe(403)
  expect(remote).toHaveBeenCalledTimes(1)
})
test('approved instructor reserves an invited-only row and sends a fixed-origin email link', async () => {
  verified(); remote.mockResolvedValueOnce(Response.json({ user: { id, email } }))
  query.mockResolvedValueOnce({ rows: [{ id: 1 }] }).mockResolvedValueOnce({ rows: [{ id: 2 }] }).mockResolvedValueOnce({ rows: [] })
  expect((await invite()).status).toBe(201)
  const [url, options] = remote.mock.calls[1]
  expect(String(url)).toContain('redirect_to=https%3A%2F%2Fapp.example.test%2Fsetup-account')
  expect(JSON.parse(options.body)).toEqual({ email, data: {} })
  expect(query.mock.calls[1][0]).toContain("'invited'")
  expect(query.mock.calls[2][1]).toEqual([id, 2])
})
test('duplicate approval is not overwritten or resent', async () => {
  verified(); query.mockResolvedValueOnce({ rows: [{ id: 1 }] }).mockResolvedValueOnce({ rows: [] })
  expect((await invite()).status).toBe(409); expect(remote).toHaveBeenCalledTimes(1)
})
test('failed mail leaves no unbound reservation and does not approve access', async () => {
  verified(); remote.mockResolvedValueOnce(new Response(null, { status: 503 }))
  query.mockResolvedValueOnce({ rows: [{ id: 1 }] }).mockResolvedValueOnce({ rows: [{ id: 2 }] }).mockResolvedValueOnce({ rows: [] })
  expect((await invite()).status).toBe(503)
  expect(query.mock.calls[2][0]).toContain('DELETE'); expect(query.mock.calls[2][0]).toContain('oidc_subject IS NULL')
})
test('unverified email cannot claim the pending account', async () => {
  remote.mockResolvedValueOnce(Response.json({ id, email }))
  expect((await setup()).status).toBe(403); expect(query).not.toHaveBeenCalled()
})
test('verified identity must match a pending UID and email, not user metadata', async () => {
  verified(); query.mockResolvedValueOnce({ rows: [] })
  expect((await setup()).status).toBe(403)
  expect(query.mock.calls[0][1]).toEqual([id, email]); expect(query.mock.calls[0][0]).toContain("role = 'invited'")
})
test('activation follows successful password update and consumes the pending state', async () => {
  verified(); remote.mockResolvedValueOnce(Response.json({ id }))
  query.mockResolvedValueOnce({ rows: [{ id: 2 }] }).mockResolvedValueOnce({ rows: [{ id: 2 }] })
  expect((await setup()).status).toBe(200)
  expect(remote.mock.calls[1][1].method).toBe('PUT')
  expect(remote.mock.calls[1][1].headers.Authorization).toBe('Bearer synthetic')
  expect(query.mock.calls[1][0]).toContain("role = 'instructor'")
})
test('password rejection does not grant instructor role', async () => {
  verified(); remote.mockResolvedValueOnce(new Response(null, { status: 422 }))
  query.mockResolvedValueOnce({ rows: [{ id: 2 }] })
  expect((await setup()).status).toBe(400); expect(query).toHaveBeenCalledTimes(1)
})
