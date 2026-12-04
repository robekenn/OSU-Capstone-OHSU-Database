// Issue #58: export against a real, throwaway Postgres database. Proves an older
// version exports its own content, a missing version is 404, and exporting writes
// nothing. Needs TEST_DATABASE_URL (a database whose name ends in "_test"), which CI
// sets; without it the suite is skipped. It resets the schema, like case-filters,
// so vitest.config.ts runs test files one at a time. All data below is synthetic.
//   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/ohsu_sim_test npm test -w server
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import pg from 'pg'
import request from 'supertest'
import type { Express } from 'express'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { docxParagraphs } from './docxText.js'

const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('GET /api/case-versions/:versionId/export (database)', () => {
  let app: Express
  let admin: pg.Client
  let closePool: () => Promise<void>
  const subject = '5d1f6a52-3c1e-4f0b-9a57-2f7a0c6e9b11'

  const download = (path: string) => request(app).get(path).set('Authorization', 'Bearer synthetic-session')
    .buffer(true).parse((res, done) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => done(null, Buffer.concat(chunks)))
    })

  // Everything an export could change, to compare before and after.
  async function snapshot() {
    const { rows } = await admin.query(`
      SELECT (SELECT json_agg(c ORDER BY id) FROM sim_case c) AS cases,
             (SELECT json_agg(v ORDER BY id) FROM case_version v) AS versions`)
    return rows[0]
  }

  beforeAll(async () => {
    const dbName = new URL(url!).pathname.slice(1)
    if (!dbName.endsWith('_test')) {
      throw new Error(`TEST_DATABASE_URL must name a database ending in _test (got "${dbName}")`)
    }
    admin = new pg.Client({ connectionString: url })
    await admin.connect()
    await admin.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
    await admin.query(readFileSync(resolve(__dirname, '../../db/schema.sql'), 'utf8'))
    await admin.query(
      "INSERT INTO app_user (id, oidc_subject, name, email, role) VALUES (9001, $1, 'Synthetic Instructor', 'instructor@example.test', 'instructor')",
      [subject],
    )
    // One case with an approved version 1 and a current draft version 2.
    await admin.query(`
      INSERT INTO sim_case (id, title) VALUES (9101, 'Synthetic Export Case');
      INSERT INTO case_version (id, case_id, version_number, status, content, created_at) VALUES
        (9201, 9101, 1, 'approved', '{"orders": {"diet": "Synthetic diet from version one"}}', '2026-11-01T17:00:00'),
        (9202, 9101, 2, 'draft', '{"orders": {"diet": "Synthetic diet from version two"}}', '2026-11-20T17:00:00');
      UPDATE sim_case SET current_version_id = 9202 WHERE id = 9101;
    `)

    process.env.DATABASE_URL = url
    vi.stubEnv('SUPABASE_URL', 'https://identity.example.test')
    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'synthetic-publishable-placeholder')
    vi.stubGlobal('fetch', async () => Response.json({ id: subject }))
    // Imported only now, because db.ts reads DATABASE_URL when it loads.
    const appModule = await import('../src/app.js')
    const dbModule = await import('../src/db.js')
    app = appModule.createApp()
    closePool = () => dbModule.pool.end()
  })

  afterAll(async () => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    await closePool?.()
    await admin?.end()
  })

  test('an older version exports its own content, not the current version', async () => {
    const before = await snapshot()
    const response = await download('/api/case-versions/9201/export?format=docx')
    expect(response.status).toBe(200)
    const paragraphs = docxParagraphs(response.body as Buffer)
    expect(paragraphs).toContain('Synthetic diet from version one')
    expect(paragraphs).not.toContain('Synthetic diet from version two')
    expect(paragraphs.some((text) => text.startsWith('Version 1 · Status: Approved'))).toBe(true)
    expect(response.headers['cache-control']).toBe('private, no-store')
    expect(await snapshot()).toEqual(before)
  })

  test('the current version exports as PDF too', async () => {
    const response = await download('/api/case-versions/9202/export?format=pdf')
    expect(response.status).toBe(200)
    expect((response.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-')
  })

  test('a missing version is 404 and changes nothing', async () => {
    const before = await snapshot()
    const response = await request(app).get('/api/case-versions/9999/export?format=pdf')
      .set('Authorization', 'Bearer synthetic-session')
    expect(response.status).toBe(404)
    expect(await snapshot()).toEqual(before)
  })

  test('requires a signed-in instructor', async () => {
    const response = await request(app).get('/api/case-versions/9201/export?format=pdf')
    expect(response.status).toBe(401)
  })
})
