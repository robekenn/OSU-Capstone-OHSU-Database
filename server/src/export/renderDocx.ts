import {
  Document, Footer, HeadingLevel, LeaderType, Packer, PageNumber, Paragraph, ShadingType, Tab, Table, TableCell,
  TableRow, TabStopType, TextRun, WidthType,
} from 'docx'
import { BLANK_LIST_ITEMS, BLANK_TABLE_ROWS } from './exportModel.js'
import type { ExportDocument, ExportField, ExportValue } from './exportModel.js'

// Word export (#58), built with the `docx` package. Word handles any Unicode text,
// so this is the lossless format; the PDF uses built-in fonts with a smaller set
// of characters (see renderPdf.ts).

// US Letter with 0.75-inch margins, in twips (1/1440 inch).
const PAGE = { width: 12240, height: 15840, margin: 1080 }
const TEXT_WIDTH = PAGE.width - 2 * PAGE.margin
const BLANK_ROW_HEIGHT = 480

const CHECKED = '[x]'
const UNCHECKED = '[ ]'

// One run per line, so line breaks typed in a field survive.
function runs(text: string, options: { bold?: boolean; italics?: boolean } = {}): TextRun[] {
  return text.split('\n').map((line, index) => new TextRun({ text: line, break: index > 0 ? 1 : undefined, ...options }))
}

// A line to write on: the label, then underscores to the right margin.
function writeLine(label = ''): Paragraph {
  return new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: TEXT_WIDTH, leader: LeaderType.UNDERSCORE }],
    spacing: { before: 120 },
    children: [new TextRun({ children: [label, new Tab()] })],
  })
}

function cell(text: string, header = false): TableCell {
  return new TableCell({
    children: [new Paragraph({ children: runs(text, { bold: header }) })],
    shading: header ? { type: ShadingType.CLEAR, fill: 'E7E7E7', color: 'auto' } : undefined,
  })
}

function table(columns: string[], rows: string[][]): Table {
  const body = rows.length > 0 ? rows : Array.from({ length: BLANK_TABLE_ROWS }, () => columns.map(() => ''))
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: columns.map((column) => cell(column, true)) }),
      ...body.map((row) => new TableRow({
        height: rows.length > 0 ? undefined : { value: BLANK_ROW_HEIGHT, rule: 'atLeast' },
        children: row.map((text) => cell(text)),
      })),
    ],
  })
}

function value(saved: ExportValue): Array<Paragraph | Table> {
  switch (saved.kind) {
    case 'text':
      return saved.text.trim() === ''
        ? Array.from({ length: saved.lines }, () => writeLine())
        : [new Paragraph({ children: runs(saved.text) })]
    case 'choices': {
      const mark = saved.style === 'radio' ? (checked: boolean) => (checked ? '(x)' : '( )')
        : (checked: boolean) => (checked ? CHECKED : UNCHECKED)
      const lines = saved.options.map((option) => new Paragraph({ children: runs(mark(option.checked) + ' ' + option.label) }))
      if (saved.other !== undefined) {
        lines.push(saved.other.trim() === ''
          ? writeLine(UNCHECKED + ' Other (describe): ')
          : new Paragraph({ children: runs(CHECKED + ' Other (describe): ' + saved.other) }))
      }
      return lines
    }
    case 'list':
      return saved.items.length > 0
        ? saved.items.map((item, index) => new Paragraph({ children: runs(`${index + 1}. ${item}`) }))
        : Array.from({ length: BLANK_LIST_ITEMS }, (_unused, index) => writeLine(`${index + 1}. `))
    case 'table':
      return [table(saved.columns, saved.rows), new Paragraph({ children: [] })]
    case 'roles':
      return saved.roles.flatMap((role) => {
        const label = `${role.selected ? CHECKED : UNCHECKED} ${role.role}: ${saved.detailLabel}: `
        const line = role.detail.trim() === ''
          ? writeLine(label)
          : new Paragraph({ spacing: { before: 120 }, children: runs(label + role.detail) })
        return [line, ...role.extra.map((extra) => new Paragraph({ indent: { left: 360 }, children: runs(extra) }))]
      })
    case 'raw':
      return saved.lines.length > 0
        ? saved.lines.map((line) => new Paragraph({ children: runs(line) }))
        : [writeLine()]
  }
}

function field(saved: ExportField): Array<Paragraph | Table> {
  return [
    new Paragraph({ keepNext: true, spacing: { before: 200, after: 60 }, children: runs(saved.label, { bold: true }) }),
    ...value(saved.value),
  ]
}

export function docxDocument(doc: ExportDocument): Document {
  const children: Array<Paragraph | Table> = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: runs(doc.title) }),
    new Paragraph({ children: runs(`Version ${doc.versionNumber} · Status: ${doc.status} · Saved: ${doc.savedAt}`) }),
    new Paragraph({ children: runs(`Exported: ${doc.exportedAt}`) }),
    new Paragraph({
      spacing: { before: 120 },
      children: runs('Blank fields are left blank on purpose, so this copy can be filled in by hand.', { italics: true }),
    }),
  ]
  for (const section of doc.sections) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, keepNext: true, spacing: { before: 360 }, children: runs(section.title) }))
    for (const saved of section.fields) children.push(...field(saved))
    if (section.additional.length > 0) {
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, keepNext: true, spacing: { before: 240 }, children: runs('Additional content') }))
      for (const saved of section.additional) children.push(...field(saved))
    }
  }
  if (doc.additional.length > 0) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, keepNext: true, spacing: { before: 360 }, children: runs('Additional content') }))
    children.push(new Paragraph({
      children: runs('Saved with this version under names the current template does not use.', { italics: true }),
    }))
    for (const saved of doc.additional) children.push(...field(saved))
  }

  return new Document({
    title: doc.title,
    creator: 'OHSU Simulation Case Database',
    description: `Simulation case version ${doc.versionNumber}`,
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    sections: [{
      properties: {
        page: {
          size: { width: PAGE.width, height: PAGE.height },
          margin: { top: PAGE.margin, right: PAGE.margin, bottom: PAGE.margin, left: PAGE.margin },
        },
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            children: [new TextRun({
              children: [`${doc.title} · Version ${doc.versionNumber} · Page `, PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES],
            })],
          })],
        }),
      },
      children,
    }],
  })
}

export async function renderDocx(doc: ExportDocument): Promise<Buffer> {
  return Packer.toBuffer(docxDocument(doc))
}
