import { caseTemplate } from './caseTemplate.js'
import type { Field } from './caseTemplate.js'

// Turns one saved case version into a format-neutral outline that the Word and PDF
// renderers both draw (#58). It follows the template's section order and labels,
// like the case detail page, with two differences for printing:
//   - every section and field appears, and blank ones stay blank, so a printout
//     can be filled in by hand;
//   - saved content the current template doesn't know about is kept under
//     "Additional content" instead of being dropped.
// It only reads the content. Nothing here infers missing values or rewrites legacy ones.

export type ChoiceOption = { label: string; checked: boolean }

export type ExportValue =
  // `lines` is how many write-in lines to draw when the text is blank.
  | { kind: 'text'; text: string; lines: number }
  // `other` is undefined when the field has no "Other" choice.
  | { kind: 'choices'; style: 'checkbox' | 'radio'; options: ChoiceOption[]; other?: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'table'; columns: string[]; rows: string[][] }
  | { kind: 'roles'; detailLabel: string; roles: ExportRole[] }
  // Saved content whose shape doesn't match its field, shown as plain lines.
  | { kind: 'raw'; lines: string[] }

export type ExportRole = { role: string; selected: boolean; detail: string; extra: string[] }
export type ExportField = { label: string; value: ExportValue }
export type ExportSection = { title: string; fields: ExportField[]; additional: ExportField[] }

export type ExportDocument = {
  title: string
  caseId: number
  versionNumber: number
  status: string
  savedAt: string
  exportedAt: string
  sections: ExportSection[]
  // Whole sections saved under keys the template doesn't have.
  additional: ExportField[]
}

export type SavedVersion = {
  caseId: number
  title: string
  versionNumber: number
  status: string
  createdAt: Date | string | null
  content: unknown
}

// How many write-in lines a blank field gets on paper.
const BLANK_TEXT_LINES = 1
const BLANK_TEXTAREA_LINES = 4
export const BLANK_TABLE_ROWS = 3
export const BLANK_LIST_ITEMS = 3

// Dates on the printout are shown in Oregon time, with the zone named.
// (dateStyle can't be combined with timeZoneName, so the parts are listed.)
const DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
  timeZone: 'America/Los_Angeles', timeZoneName: 'short',
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Characters that can't appear in a Word document's XML (control characters and
// unpaired surrogates). Word refuses to open a file that contains them.
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

export function cleanText(value: string): string {
  return value.replace(/\r\n?/g, '\n').replace(INVALID_XML, '')
}

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

// Any JSON value as readable lines. Used for legacy or unexpected content.
export function rawLines(value: unknown, indent = ''): string[] {
  if (value === null || value === undefined) return []
  if (typeof value === 'string') return cleanText(value).split('\n').map((line) => indent + line)
  if (typeof value !== 'object') return [indent + String(value)]
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      const lines = rawLines(item, indent + '  ')
      return lines.length === 0 ? [] : [indent + '- ' + lines[0].trimStart(), ...lines.slice(1)]
    })
  }
  return Object.entries(value).flatMap(([key, item]) => {
    if (item === null || typeof item !== 'object') {
      const lines = rawLines(item)
      return [indent + cleanText(key) + ': ' + (lines[0] ?? ''), ...lines.slice(1).map((line) => indent + '  ' + line)]
    }
    return [indent + cleanText(key) + ':', ...rawLines(item, indent + '  ')]
  })
}

function raw(value: unknown): ExportValue {
  return { kind: 'raw', lines: rawLines(value) }
}

function cellText(value: unknown): string {
  return typeof value === 'string' ? cleanText(value) : rawLines(value).join('\n')
}

function choices(field: Extract<Field, { kind: 'checkboxes' | 'radio' }>, value: unknown, other: unknown): ExportValue {
  let picked: string[]
  if (value === undefined || value === null) picked = []
  else if (field.kind === 'radio' && typeof value === 'string') picked = value.trim() === '' ? [] : [value]
  else if (field.kind === 'checkboxes' && Array.isArray(value) && value.every((item) => typeof item === 'string')) picked = value
  else return raw(value)

  const options = field.options.map((label) => ({ label, checked: picked.includes(label) }))
  // A saved choice that is no longer an option stays visible and checked.
  for (const label of picked) {
    if (label.trim() !== '' && !field.options.includes(label)) options.push({ label: cleanText(label), checked: true })
  }
  const result: ExportValue = { kind: 'choices', style: field.kind === 'radio' ? 'radio' : 'checkbox', options }
  if (field.kind === 'checkboxes' && field.hasOther) result.other = typeof other === 'string' ? cleanText(other) : ''
  return result
}

function list(value: unknown): ExportValue {
  if (value === undefined || value === null) return { kind: 'list', items: [] }
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) return raw(value)
  return { kind: 'list', items: value.filter(hasText).map(cleanText) }
}

function table(field: Extract<Field, { kind: 'table' }>, value: unknown): ExportValue {
  if (value === undefined || value === null) value = []
  if (!Array.isArray(value) || !value.every(isRecord)) return raw(value)
  const rows = value.filter((row) => Object.values(row).some((cell) => cell !== null && cell !== undefined && cell !== ''))
  // Template columns first, then any saved column the template no longer has.
  const keys = [...new Set([...field.columns.map((column) => column.key), ...rows.flatMap(Object.keys)])]
  return {
    kind: 'table',
    columns: keys.map((key) => field.columns.find((column) => column.key === key)?.label ?? cleanText(key)),
    rows: rows.map((row) => keys.map((key) => cellText(row[key]))),
  }
}

// Roles are saved as [{ role, detail }]. Older drafts saved a list of role names.
function roles(field: Extract<Field, { kind: 'roles' }>, value: unknown): ExportValue {
  if (value === undefined || value === null) value = []
  if (!Array.isArray(value) || !value.every((row) => typeof row === 'string' || (isRecord(row) && typeof row.role === 'string'))) {
    return raw(value)
  }
  const saved: ExportRole[] = []
  for (const row of value as Array<string | Record<string, unknown>>) {
    if (typeof row === 'string') {
      saved.push({ role: cleanText(row), selected: true, detail: '', extra: [] })
      continue
    }
    if (row.selected === 'false' || row.selected === false) continue
    const extra = Object.entries(row).filter(([key]) => !['role', 'detail', 'selected'].includes(key))
    saved.push({
      role: cleanText(row.role as string),
      selected: true,
      detail: cellText(row.detail),
      extra: extra.flatMap(([key, item]) => rawLines({ [key]: item })),
    })
  }
  const listed: ExportRole[] = field.options.map((role) =>
    saved.find((row) => row.role === role) ?? { role, selected: false, detail: '', extra: [] })
  const unlisted = saved.filter((row) => !field.options.includes(row.role))
  return { kind: 'roles', detailLabel: field.detailLabel, roles: [...listed, ...unlisted] }
}

function fieldValue(field: Field, values: Record<string, unknown>): ExportValue {
  const value = values[field.key]
  switch (field.kind) {
    case 'text':
    case 'textarea':
      if (value === undefined || value === null) {
        return { kind: 'text', text: '', lines: field.kind === 'text' ? BLANK_TEXT_LINES : BLANK_TEXTAREA_LINES }
      }
      if (typeof value !== 'string') return raw(value)
      return { kind: 'text', text: cleanText(value), lines: field.kind === 'text' ? BLANK_TEXT_LINES : BLANK_TEXTAREA_LINES }
    case 'checkboxes':
    case 'radio':
      return choices(field, value, values[field.key + 'Other'])
    case 'list':
      return list(value)
    case 'table':
      return table(field, value)
    case 'roles':
      return roles(field, value)
  }
}

function additionalLabel(key: string): string {
  // Same wording as the detail page for the old shared participant count (#44).
  return key === 'participantCounts' ? 'Legacy participant count' : cleanText(key)
}

function hasContent(value: unknown): boolean {
  if (value === null || value === undefined) return false
  if (typeof value === 'string') return value.trim() !== ''
  if (Array.isArray(value)) return value.some(hasContent)
  if (isRecord(value)) return Object.values(value).some(hasContent)
  return true
}

export function formatDate(value: Date | string | null): string {
  if (value === null) return 'Not available'
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? 'Not available' : DATE_FORMAT.format(date)
}

export function statusLabel(status: string): string {
  const words = cleanText(status).replace(/_/g, ' ').trim()
  return words === '' ? 'Unknown' : words[0].toUpperCase() + words.slice(1)
}

export function buildExport(version: SavedVersion, exportedAt: Date): ExportDocument {
  const content: Record<string, unknown> = isRecord(version.content) ? version.content : {}
  const sections = caseTemplate.map((section): ExportSection => {
    const saved = content[section.key]
    const values = isRecord(saved) ? saved : {}
    // A checkbox field's "Other" text is saved beside it as <key>Other. It is shown
    // with the field, unless it isn't text, in which case it stays visible below.
    const known = new Set(section.fields.flatMap((field) =>
      field.kind === 'checkboxes' && field.hasOther && ['string', 'undefined'].includes(typeof values[field.key + 'Other'])
        ? [field.key, field.key + 'Other'] : [field.key]))
    const additional: ExportField[] = Object.entries(values)
      .filter(([key, value]) => !known.has(key) && hasContent(value))
      .map(([key, value]) => ({ label: additionalLabel(key), value: raw(value) }))
    // A section saved as something other than an object can't be matched to fields.
    if (saved !== undefined && saved !== null && !isRecord(saved) && hasContent(saved)) {
      additional.push({ label: 'Saved value', value: raw(saved) })
    }
    return {
      title: section.title,
      fields: section.fields.map((field) => ({ label: field.label, value: fieldValue(field, values) })),
      additional,
    }
  })

  const templateKeys = new Set(caseTemplate.map((section) => section.key))
  const additional: ExportField[] = Object.entries(content)
    .filter(([key, value]) => !templateKeys.has(key) && hasContent(value))
    .map(([key, value]) => ({ label: cleanText(key), value: raw(value) }))
  // Content that isn't an object at all (very old or damaged data) is still shown.
  if (!isRecord(version.content) && hasContent(version.content)) {
    additional.push({ label: 'Saved content', value: raw(version.content) })
  }

  return {
    title: cleanText(version.title),
    caseId: version.caseId,
    versionNumber: version.versionNumber,
    status: statusLabel(version.status),
    savedAt: formatDate(version.createdAt),
    exportedAt: formatDate(exportedAt),
    sections,
    additional,
  }
}
