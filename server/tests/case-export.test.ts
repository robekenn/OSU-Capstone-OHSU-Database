// Issue #58 / FR-9: Word and PDF export of a case version. All case content here is
// fictional (see fixtures/syntheticCase.ts).
import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { caseTemplate as clientTemplate } from '../../client/src/templates/caseTemplate'
import { caseTemplate } from '../src/export/caseTemplate.js'
import { buildExport, cleanText, formatDate, rawLines } from '../src/export/exportModel.js'
import type { ExportDocument, ExportValue, SavedVersion } from '../src/export/exportModel.js'
import { pdfDefinition, toWin1252 } from '../src/export/pdfDefinition.js'
import { renderDocx } from '../src/export/renderDocx.js'
import { docxFile, docxParagraphs } from './docxText.js'
import { syntheticCaseContent } from './fixtures/syntheticCase.js'

const { query } = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('../src/db.js', () => ({ pool: { query }, withTransaction: vi.fn() }))
import { exportFilename, exportsRouter } from '../src/routes/exports.js'
import type { Renderer } from '../src/routes/exports.js'

const EXPORTED_AT = new Date('2026-12-01T20:00:00Z')
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

function version(content: unknown, overrides: Partial<SavedVersion> = {}): SavedVersion {
  return { caseId: 7, title: 'Synthetic Sepsis Case', versionNumber: 3, status: 'draft',
    createdAt: new Date('2026-11-30T22:05:00Z'), content, ...overrides }
}

function fieldValue(doc: ExportDocument, sectionTitle: string, label: string): ExportValue {
  const field = doc.sections.find((section) => section.title === sectionTitle)?.fields.find((item) => item.label === label)
  if (!field) throw new Error(`${sectionTitle} / ${label} not found`)
  return field.value
}

// Checks that each expected string appears, in this order, in the list of paragraphs.
function expectInOrder(paragraphs: string[], expected: string[]) {
  let from = 0
  for (const text of expected) {
    const at = paragraphs.findIndex((paragraph, index) => index >= from && paragraph.includes(text))
    expect(at, `"${text}" should appear after paragraph ${from}`).toBeGreaterThanOrEqual(0)
    from = at + 1
  }
}

describe('template copy', () => {
  test('the server copy matches the client template exactly', () => {
    expect(caseTemplate).toEqual(clientTemplate)
  })
})

describe('export outline', () => {
  test('a fully filled-in case keeps every section and field in template order', () => {
    const doc = buildExport(version(syntheticCaseContent), EXPORTED_AT)
    expect(doc.sections.map((section) => section.title)).toEqual(caseTemplate.map((section) => section.title))
    doc.sections.forEach((section, index) => {
      expect(section.fields.map((field) => field.label)).toEqual(caseTemplate[index].fields.map((field) => field.label))
      expect(section.additional).toEqual([])
    })
    expect(doc.additional).toEqual([])
    expect(doc).toMatchObject({ title: 'Synthetic Sepsis Case', versionNumber: 3, status: 'Draft',
      savedAt: 'November 30, 2026 at 2:05 PM PST', exportedAt: 'December 1, 2026 at 12:00 PM PST' })
  })

  test('renders every field type from saved content', () => {
    const doc = buildExport(version(syntheticCaseContent), EXPORTED_AT)
    expect(fieldValue(doc, 'Patient Chart', 'History of Present Illness')).toEqual({ kind: 'text',
      text: 'Fictional history, first line.\nFictional history, second line.', lines: 4 })
    expect(fieldValue(doc, 'Simulation Operations: Setting/Environment', 'Room')).toEqual({
      kind: 'choices', style: 'checkbox', other: 'Synthetic step-down room',
      options: expect.arrayContaining([{ label: 'Medical-Surgical Unit', checked: true }, { label: 'ICU', checked: false }]),
    })
    expect(fieldValue(doc, 'HiFi SP Case Script (use if necessary)', 'How comfortable are learners with simulation as a learning tool'))
      .toEqual({ kind: 'choices', style: 'radio', options: [
        { label: 'Very', checked: false }, { label: 'Somewhat', checked: true }, { label: 'Novice', checked: false }] })
    expect(fieldValue(doc, 'Learning Outcomes & Objectives', 'Objectives')).toEqual({ kind: 'list',
      items: ['Synthetic objective: obtain a full set of vital signs within 5 minutes', 'Synthetic objective: report using SBAR'] })
    expect(fieldValue(doc, 'Orders', 'Medications')).toEqual({ kind: 'table',
      columns: ['Name', 'Dose', 'Route', 'Time', 'Indication'],
      rows: [['Synthetic med B', '1 g', 'IV', '1200', 'Example only']] })
    const participants = fieldValue(doc, 'Roles', 'Participants')
    expect(participants).toEqual({ kind: 'roles', detailLabel: 'number of learners', roles: [
      { role: 'Primary Active Participants', selected: true, detail: '2', extra: [] },
      { role: 'Secondary Active Participants', selected: false, detail: '', extra: [] },
      { role: 'Observers', selected: true, detail: '6-10', extra: [] },
      { role: 'Recorder', selected: false, detail: '', extra: [] },
    ] })
  })

  test('an empty version still lists every field, blank, for filling in by hand', () => {
    const doc = buildExport(version({}), EXPORTED_AT)
    expect(doc.sections).toHaveLength(caseTemplate.length)
    expect(fieldValue(doc, 'General Information', 'Campus')).toEqual({ kind: 'text', text: '', lines: 1 })
    expect(fieldValue(doc, 'Patient Chart', 'Social History')).toEqual({ kind: 'text', text: '', lines: 4 })
    expect(fieldValue(doc, 'Orders', 'Labs')).toEqual({ kind: 'list', items: [] })
    expect(fieldValue(doc, 'Orders', 'Medications')).toMatchObject({ kind: 'table', rows: [] })
    expect(fieldValue(doc, 'Simulation Operations: Patient Details', 'Type')).toEqual({ kind: 'choices', style: 'checkbox',
      options: [{ label: 'Manikin', checked: false }, { label: 'SP', checked: false }, { label: 'Embedded Participant', checked: false }] })
    expect(fieldValue(doc, 'Simulation Operations: Equipment/Supplies', 'Specialty Equipment')).toMatchObject({ other: '' })
    // Null or non-object content (very old data) produces the same blank outline.
    expect(buildExport(version(null), EXPORTED_AT).sections).toEqual(doc.sections)
  })

  test('keeps legacy, unknown, and mismatched content under Additional content', () => {
    const doc = buildExport(version({
      roles: { participants: ['Observers', 'Custom role'], participantCounts: '6-10' },
      debriefing: { retiredField: 'Keep this unknown field', debriefMinutes: ['not', 'text'] },
      settingEnvironment: { room: ['ICU', 'Retired room'], roomOther: 42 },
      legacySection: { oldField: 'Keep this legacy value', zero: 0, flag: false },
      evaluation: 'A section saved as plain text',
    }), EXPORTED_AT)
    expect(fieldValue(doc, 'Roles', 'Participants')).toMatchObject({ roles: expect.arrayContaining([
      { role: 'Observers', selected: true, detail: '', extra: [] },
      { role: 'Custom role', selected: true, detail: '', extra: [] },
    ]) })
    const roles = doc.sections.find((section) => section.title === 'Roles')
    expect(roles?.additional).toEqual([{ label: 'Legacy participant count', value: { kind: 'raw', lines: ['6-10'] } }])
    const debriefing = doc.sections.find((section) => section.title === 'Debriefing Guide')
    expect(debriefing?.additional).toEqual([{ label: 'retiredField', value: { kind: 'raw', lines: ['Keep this unknown field'] } }])
    expect(fieldValue(doc, 'Debriefing Guide', 'Debrief length (minutes)')).toEqual({ kind: 'raw', lines: ['- not', '- text'] })
    expect(fieldValue(doc, 'Simulation Operations: Setting/Environment', 'Room')).toMatchObject({
      other: '', options: expect.arrayContaining([{ label: 'Retired room', checked: true }]) })
    expect(doc.sections.find((section) => section.title === 'Simulation Operations: Setting/Environment')?.additional)
      .toEqual([{ label: 'roomOther', value: { kind: 'raw', lines: ['42'] } }])
    expect(doc.sections.find((section) => section.title === 'Evaluation')?.additional)
      .toEqual([{ label: 'Saved value', value: { kind: 'raw', lines: ['A section saved as plain text'] } }])
    expect(doc.additional).toEqual([{ label: 'legacySection', value: { kind: 'raw',
      lines: ['oldField: Keep this legacy value', 'zero: 0', 'flag: false'] } }])
  })

  test('reads without changing the saved content', () => {
    const content = structuredClone(syntheticCaseContent)
    buildExport(version(content), EXPORTED_AT)
    expect(content).toEqual(syntheticCaseContent)
  })

  test('removes characters that would corrupt a Word file, and handles odd values', () => {
    expect(cleanText('Synthetic\u0000 text\u0007\r\nnext \uD800line')).toBe('Synthetic text\nnext line')
    expect(rawLines({ list: [{ a: 'b' }], empty: null })).toEqual(['list:', '  - a: b', 'empty: '])
    expect(formatDate('not a date')).toBe('Not available')
    expect(formatDate(null)).toBe('Not available')
  })
})

describe('Word file', () => {
  test('contains every section and its content in template order', async () => {
    const file = await renderDocx(buildExport(version(syntheticCaseContent), EXPORTED_AT))
    expect(file.subarray(0, 2).toString()).toBe('PK')
    const paragraphs = docxParagraphs(file)
    expectInOrder(paragraphs, [
      'Synthetic Sepsis Case', 'Version 3 · Status: Draft · Saved: November 30, 2026 at 2:05 PM PST',
      ...caseTemplate.map((section) => section.title),
    ])
    expectInOrder(paragraphs, ['Home Medications', 'Name', 'Dose', 'Synthetic med A', '10 mg'])
    expectInOrder(paragraphs, ['Room', '[x] Medical-Surgical Unit', '[ ] ICU', '[x] Other (describe): Synthetic step-down room'])
    expectInOrder(paragraphs, ['Participants', '[x] Primary Active Participants: number of learners: 2',
      '[ ] Secondary Active Participants: number of learners:', '[x] Observers: number of learners: 6-10'])
    expectInOrder(paragraphs, ['How comfortable should the learner be with their goals/objectives', '( ) Expert', '(x) Novice'])
    expect(paragraphs).toContain('Fictional history, first line.\nFictional history, second line.')
    expect(paragraphs).toContain('Call if synthetic SpO2 ≥ 99% or ≤ 88%')
    expect(docxFile(file, 'docProps/core.xml')).toContain('Synthetic Sepsis Case')
  })

  test('a blank version prints blank fields and an empty table to fill in', async () => {
    const paragraphs = docxParagraphs(await renderDocx(buildExport(version({}), EXPORTED_AT)))
    const after = (label: string, count: number) => paragraphs.slice(paragraphs.indexOf(label) + 1, paragraphs.indexOf(label) + 1 + count)
    expect(after('Allergies', 2)).toEqual(['\t', 'Height'])
    expect(after('Social History', 5)).toEqual(['\t', '\t', '\t', '\t', 'Home Medications'])
    expect(after('Labs', 4)).toEqual(['1. \t', '2. \t', '3. \t', 'Medications'])
    expect(after('Type', 4)).toEqual(['[ ] Manikin', '[ ] SP', '[ ] Embedded Participant', 'Manikin: size and fidelity'])
    expect(paragraphs).toContain('[ ] Other (describe): \t')
    expect(paragraphs).toContain('[ ] Primary Active Participants: number of learners: \t')
    // A blank table keeps its header and three empty rows (header + 3 x 5 cells).
    expect(after('Medications', 21)).toEqual(['Name', 'Dose', 'Route', 'Time', 'Indication', ...Array(15).fill(''), ''])
  })
})

describe('PDF definition', () => {
  test('lists every section in template order with the version heading first', () => {
    const { definition, replaced } = pdfDefinition(buildExport(version(syntheticCaseContent), EXPORTED_AT))
    expect(definition).toMatchObject({ pageSize: 'LETTER', defaultStyle: { font: 'Helvetica' } })
    const content = definition.content as Array<{ text?: string; style?: string }>
    expect(content[0]).toEqual({ text: 'Synthetic Sepsis Case', style: 'title' })
    expect(content.filter((node) => node.style === 'section').map((node) => node.text))
      .toEqual(caseTemplate.map((section) => section.title))
    expect(JSON.stringify(content)).toContain('Call if synthetic SpO2 >= 99% or <= 88%')
    expect(replaced).toBe(0)
    const footer = definition.footer as (page: number, pages: number) => { text: string }
    expect(footer(2, 9).text).toBe('Synthetic Sepsis Case · Version 3 · Page 2 of 9')
  })

  test('says when characters outside the PDF font had to be changed', () => {
    expect(toWin1252('SpO2 ≥ 92%, 37.8 °C, 5 μg, “quoted” – ok')).toEqual({ text: 'SpO2 >= 92%, 37.8 °C, 5 µg, “quoted” – ok', replaced: 0 })
    expect(toWin1252('ő 漢')).toEqual({ text: 'o ?', replaced: 2 })
    const { definition, replaced } = pdfDefinition(buildExport(version({ orders: { diet: 'Synthetic 漢 diet' } }), EXPORTED_AT))
    expect(replaced).toBe(1)
    expect(JSON.stringify(definition.content)).toContain('1 character in this case can\'t be shown in this PDF\'s font')
  })
})

describe('GET /api/case-versions/:versionId/export', () => {
  const failing: Renderer = async () => { throw new Error('Synthetic renderer failure') }
  function appWith(renderers: Parameters<typeof exportsRouter>[0] = {}) {
    const app = express()
    app.use('/api/case-versions', exportsRouter(renderers))
    app.use((_error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(500).json({ error: 'internal_error' })
    })
    return app
  }
  // Collects the response body as bytes instead of text.
  const binary = (res: NodeJS.ReadableStream, done: (error: Error | null, body: Buffer) => void) => {
    const chunks: Buffer[] = []
    res.on('data', (chunk: Buffer) => chunks.push(chunk))
    res.on('end', () => done(null, Buffer.concat(chunks)))
  }
  const app = appWith()
  const saved = { caseId: 7, title: 'Synthetic Sepsis Case', versionNumber: 2, status: 'approved',
    createdAt: new Date('2026-11-20T18:00:00Z'), content: syntheticCaseContent }

  beforeEach(() => { query.mockReset() })

  test('exports the requested version as Word, reading only', async () => {
    query.mockResolvedValue({ rows: [saved] })
    const response = await request(app).get('/api/case-versions/12/export?format=docx').buffer(true).parse(binary)
    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toContain(DOCX)
    expect(response.headers['content-disposition']).toBe('attachment; filename="synthetic-sepsis-case-v2.docx"')
    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expectInOrder(docxParagraphs(response.body as Buffer), ['Synthetic Sepsis Case', 'Version 2 · Status: Approved',
      ...caseTemplate.map((section) => section.title)])
    expect(query).toHaveBeenCalledTimes(1)
    expect(query.mock.calls[0][1]).toEqual([12])
    expect(query.mock.calls[0][0]).toMatch(/WHERE v\.id = \$1/)
    expect(query.mock.calls[0][0]).not.toMatch(/INSERT|UPDATE|DELETE|current_version_id/)
  })

  test('exports the requested version as PDF', async () => {
    query.mockResolvedValue({ rows: [saved] })
    const response = await request(app).get('/api/case-versions/12/export?format=pdf').buffer(true).parse(binary)
    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toContain('application/pdf')
    expect(response.headers['content-disposition']).toBe('attachment; filename="synthetic-sepsis-case-v2.pdf"')
    const body = response.body as Buffer
    expect(body.subarray(0, 5).toString()).toBe('%PDF-')
    expect(body.subarray(-8).toString()).toContain('%%EOF')
  })

  test('rejects a malformed version id or format before querying', async () => {
    for (const path of ['abc/export?format=pdf', '0/export?format=pdf', '2147483648/export?format=pdf',
      '12/export', '12/export?format=html', '12/export?format=pdf&format=docx']) {
      expect((await request(app).get('/api/case-versions/' + path)).status).toBe(400)
    }
    expect(query).not.toHaveBeenCalled()
  })

  test('returns 404 for a missing version', async () => {
    query.mockResolvedValue({ rows: [] })
    const response = await request(app).get('/api/case-versions/99/export?format=docx')
    expect(response.status).toBe(404)
    expect(response.body).toEqual({ error: 'not_found' })
  })

  test('a failed export returns 500, changes nothing, and does not leak content', async () => {
    query.mockResolvedValue({ rows: [saved] })
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await request(appWith({ docx: failing, pdf: failing })).get('/api/case-versions/12/export?format=pdf')
    expect(response.status).toBe(500)
    expect(response.body).toEqual({ error: 'export_failed' })
    expect(query).toHaveBeenCalledTimes(1)
    expect(query.mock.calls[0][0]).not.toMatch(/INSERT|UPDATE|DELETE/)
    expect(JSON.stringify(errors.mock.calls)).not.toMatch(/Synthetic/)
    errors.mockRestore()
  })

  test('database failures do not expose details', async () => {
    query.mockRejectedValue(new Error('Synthetic internal database error'))
    const response = await request(app).get('/api/case-versions/12/export?format=docx')
    expect(response.status).toBe(500)
    expect(response.body).toEqual({ error: 'internal_error' })
  })

  test('file names are plain ASCII built from the title', () => {
    expect(exportFilename('Synthetic Sepsis: Día 2 / "Quoted"', 4, 'pdf')).toBe('synthetic-sepsis-dia-2-quoted-v4.pdf')
    expect(exportFilename('漢字', 1, 'docx')).toBe('case-v1.docx')
    expect(exportFilename('x'.repeat(200), 1, 'docx')).toBe('x'.repeat(60) + '-v1.docx')
  })
})
