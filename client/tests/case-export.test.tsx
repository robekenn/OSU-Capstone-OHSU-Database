// Issue #58: Download Word / Download PDF on the case detail page. Every response
// here is a tiny fictional stand-in, not a real exported case.
import React from 'react'
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { fetchCaseExport, filenameFrom } from '../src/api/exports'
import { CaseExport } from '../src/components/CaseExport'

const originalFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = originalFetch })

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

test('downloads the requested version in the requested format', async () => {
  const requested: string[] = []
  globalThis.fetch = async (input) => {
    requested.push(String(input))
    return new Response('synthetic file bytes', { headers: {
      'Content-Type': DOCX, 'Content-Disposition': 'attachment; filename="synthetic-case-v2.docx"',
    } })
  }
  const { blob, filename } = await fetchCaseExport(12, 'docx')
  assert.deepEqual(requested, ['/api/case-versions/12/export?format=docx'])
  assert.equal(filename, 'synthetic-case-v2.docx')
  assert.equal(await blob.text(), 'synthetic file bytes')

  globalThis.fetch = async () => new Response('%PDF-', { headers: { 'Content-Type': 'application/pdf' } })
  assert.equal((await fetchCaseExport(12, 'pdf')).filename, 'case-version-12.pdf')
})

test('explains failures instead of saving a bad file', async () => {
  for (const [status, message] of [[404, /no longer exists/], [401, /Sign in/], [403, /permission/],
    [500, /Could not create the PDF file \(status 500\)\. The case was not changed/]] as const) {
    globalThis.fetch = async () => Response.json({ error: 'synthetic' }, { status })
    await assert.rejects(fetchCaseExport(12, 'pdf'), message)
  }
  globalThis.fetch = async () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } })
  await assert.rejects(fetchCaseExport(12, 'docx'), /something other than a Word file/)
})

test('only trusts a plain file name from the server', () => {
  assert.equal(filenameFrom('attachment; filename="synthetic-v1.pdf"'), 'synthetic-v1.pdf')
  assert.equal(filenameFrom('attachment; filename="../escape.pdf"'), null)
  assert.equal(filenameFrom(null), null)
})

test('shows both download buttons and an empty status region', () => {
  const html = renderToStaticMarkup(<CaseExport versionId={12} />)
  assert.match(html, /<button type="button">Download Word<\/button>/)
  assert.match(html, /<button type="button">Download PDF<\/button>/)
  assert.match(html, /<p role="status"><\/p>/)
  assert.ok(html.indexOf('Download Word') < html.indexOf('Download PDF'))
})
