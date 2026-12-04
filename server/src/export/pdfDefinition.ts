import { BLANK_LIST_ITEMS, BLANK_TABLE_ROWS } from './exportModel.js'
import type { ExportDocument, ExportField, ExportValue } from './exportModel.js'

// Builds the pdfmake document definition for a PDF export (#58). Kept apart from
// renderPdf.ts so it can be tested without generating a file.
//
// The PDF uses Helvetica, one of the 14 fonts built into every PDF reader, so no
// font files ship with the API. Those fonts only cover the Windows-1252 (Western
// European) character set. Common clinical symbols are spelled out (">=" for ≥);
// anything else becomes "?", and the PDF says how many characters that affected.
// The Word export keeps every character.

export type PdfNode = string | { [key: string]: unknown }

// US Letter in points, with 0.75-inch margins.
const MARGIN = 54
const TEXT_WIDTH = 612 - 2 * MARGIN
const LINE_GAP = 18
const INLINE_BLANK = '_'.repeat(40)

// Characters Windows-1252 adds to Latin-1 in its 0x80-0x9F range.
const WIN_1252_EXTRAS = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ')

const SUBSTITUTES: Record<string, string> = {
  '≥': '>=', '≤': '<=', '≠': '!=', '≈': '~', '→': '->', '←': '<-', '↑': '(up)', '↓': '(down)',
  '✓': 'x', '✔': 'x', '☐': '[ ]', '☑': '[x]', '☒': '[x]', '−': '-', '‐': '-', '‑': '-',
  '′': "'", '″': '"', 'μ': 'µ', 'Δ': 'delta ', ' ': ' ', ' ': ' ', '​': '', '﻿': '',
}

function inWin1252(char: string): boolean {
  const code = char.codePointAt(0) ?? 0
  return char === '\n' || (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_1252_EXTRAS.has(char)
}

// Returns text that Helvetica can draw, and how many characters had to be dropped
// or changed beyond the plain substitutions above.
export function toWin1252(text: string): { text: string; replaced: number } {
  let out = ''
  let replaced = 0
  for (const char of text) {
    if (char === '\t') out += '    '
    else if (inWin1252(char)) out += char
    else if (char in SUBSTITUTES) out += SUBSTITUTES[char]
    else {
      // Try the letter without its accent (ő -> o) before giving up.
      const plain = [...char.normalize('NFKD')].filter((part) => inWin1252(part) && part !== '\n').join('')
      out += plain === '' ? '?' : plain
      replaced += 1
    }
  }
  return { text: out, replaced }
}

function writeLines(count: number): PdfNode {
  return {
    canvas: Array.from({ length: count }, (_unused, index) => ({
      type: 'line', x1: 0, y1: LINE_GAP * (index + 1), x2: TEXT_WIDTH, y2: LINE_GAP * (index + 1),
      lineWidth: 0.5, lineColor: '#808080',
    })),
    margin: [0, 0, 0, 4],
  }
}

export function pdfDefinition(doc: ExportDocument): { definition: Record<string, unknown>; replaced: number } {
  let replaced = 0
  const t = (text: string) => {
    const result = toWin1252(text)
    replaced += result.replaced
    return result.text
  }

  function value(saved: ExportValue): PdfNode[] {
    switch (saved.kind) {
      case 'text':
        return saved.text.trim() === '' ? [writeLines(saved.lines)] : [{ text: t(saved.text) }]
      case 'choices': {
        const mark = (checked: boolean) => saved.style === 'radio' ? (checked ? '(x)' : '( )') : (checked ? '[x]' : '[ ]')
        const lines: PdfNode[] = saved.options.map((option) => ({ text: t(mark(option.checked) + ' ' + option.label) }))
        if (saved.other !== undefined) {
          lines.push({ text: saved.other.trim() === ''
            ? '[ ] Other (describe): ' + INLINE_BLANK
            : t('[x] Other (describe): ' + saved.other) })
        }
        return lines
      }
      case 'list':
        return saved.items.length > 0
          ? saved.items.map((item, index) => ({ text: t(`${index + 1}. ${item}`) }))
          : Array.from({ length: BLANK_LIST_ITEMS }, (_unused, index) => ({
            text: `${index + 1}. ${INLINE_BLANK}${INLINE_BLANK}`, margin: [0, 4, 0, 0],
          }))
      case 'table': {
        const blank = saved.rows.length === 0
        const rows = blank ? Array.from({ length: BLANK_TABLE_ROWS }, () => saved.columns.map(() => '')) : saved.rows
        return [{
          table: {
            headerRows: 1,
            widths: saved.columns.map(() => '*'),
            body: [
              saved.columns.map((column) => ({ text: t(column), bold: true, fillColor: '#E7E7E7' })),
              ...rows.map((row) => row.map((cell) => blank ? { text: ' ', margin: [0, 6, 0, 6] } : { text: t(cell) })),
            ],
          },
          margin: [0, 2, 0, 6],
        }]
      }
      case 'roles':
        return saved.roles.flatMap((role): PdfNode[] => [
          {
            text: t(`${role.selected ? '[x]' : '[ ]'} ${role.role}: ${saved.detailLabel}: `)
              + (role.detail.trim() === '' ? INLINE_BLANK : t(role.detail)),
            margin: [0, 3, 0, 0],
          },
          ...role.extra.map((extra) => ({ text: t(extra), margin: [18, 0, 0, 0] })),
        ])
      case 'raw':
        return saved.lines.length > 0 ? [{ text: t(saved.lines.join('\n')) }] : [writeLines(1)]
    }
  }

  function field(saved: ExportField): PdfNode {
    const stack: PdfNode[] = [{ text: t(saved.label), style: 'label' }, ...value(saved.value)]
    // Keep a short field together with its label. Tables and long text may split
    // across pages, because an unbreakable block taller than a page can't be placed.
    const size = saved.value.kind === 'text' ? saved.value.text.length
      : saved.value.kind === 'raw' ? saved.value.lines.join('\n').length : 0
    return saved.value.kind === 'table' || size > 1200 ? { stack } : { stack, unbreakable: true }
  }

  const body: PdfNode[] = []
  for (const section of doc.sections) {
    body.push({ text: t(section.title), style: 'section' })
    body.push(...section.fields.map(field))
    if (section.additional.length > 0) {
      body.push({ text: 'Additional content', style: 'subsection' })
      body.push(...section.additional.map(field))
    }
  }
  if (doc.additional.length > 0) {
    body.push({ text: 'Additional content', style: 'section' })
    body.push({ text: 'Saved with this version under names the current template does not use.', style: 'note' })
    body.push(...doc.additional.map(field))
  }

  const title = t(doc.title)
  const header: PdfNode[] = [
    { text: title, style: 'title' },
    { text: t(`Version ${doc.versionNumber} · Status: ${doc.status} · Saved: ${doc.savedAt}`), style: 'meta' },
    { text: t(`Exported: ${doc.exportedAt}`), style: 'meta' },
    { text: 'Blank fields are left blank on purpose, so this copy can be filled in by hand.', style: 'note' },
  ]
  // Counted last, after every piece of text has been converted.
  if (replaced > 0) {
    header.push({
      text: `${replaced} character${replaced === 1 ? '' : 's'} in this case can't be shown in this PDF's font `
        + 'and appear as "?" or without accents. Download the Word file to see them.',
      style: 'note',
    })
  }

  const footerText = `${title} · Version ${doc.versionNumber}`
  return {
    replaced,
    definition: {
      info: { title, creator: 'OHSU Simulation Case Database', subject: `Simulation case version ${doc.versionNumber}` },
      pageSize: 'LETTER',
      pageMargins: [MARGIN, MARGIN, MARGIN, MARGIN],
      defaultStyle: { font: 'Helvetica', fontSize: 10, lineHeight: 1.2 },
      styles: {
        title: { fontSize: 18, bold: true, margin: [0, 0, 0, 4] },
        meta: { fontSize: 9, color: '#333333' },
        note: { fontSize: 9, italics: true, margin: [0, 6, 0, 0] },
        section: { fontSize: 14, bold: true, margin: [0, 18, 0, 2] },
        subsection: { fontSize: 12, bold: true, margin: [0, 12, 0, 2] },
        label: { bold: true, margin: [0, 8, 0, 2] },
        footer: { fontSize: 8, color: '#333333' },
      },
      footer: (currentPage: number, pageCount: number) => ({
        text: `${footerText} · Page ${currentPage} of ${pageCount}`, style: 'footer', margin: [MARGIN, 20, MARGIN, 0],
      }),
      content: [...header, ...body],
    },
  }
}
