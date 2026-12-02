import pdfmake from 'pdfmake'
import type { ExportDocument } from './exportModel.js'
import { pdfDefinition } from './pdfDefinition.js'

// PDF export (#58), built with pdfmake 0.3 on the server. See
// docs/rfcs/2026-12-01-case-export-libraries.md for why, and for its limits.

// Built-in PDF fonts: nothing is read from disk and no font files are deployed.
const STANDARD_FONTS = {
  Helvetica: {
    normal: 'Helvetica',
    bold: 'Helvetica-Bold',
    italics: 'Helvetica-Oblique',
    bolditalics: 'Helvetica-BoldOblique',
  },
}
const FONT_NAMES = new Set<string>(Object.values(STANDARD_FONTS.Helvetica))

let configured = false

function configure() {
  if (configured) return
  pdfmake.addFonts(STANDARD_FONTS)
  // An export never needs to fetch anything. Refusing all URLs and every local
  // path except the built-in font names means case text can never make the
  // server download a URL or read a file (pdfmake CVE-2026-26801).
  pdfmake.setUrlAccessPolicy(() => false)
  pdfmake.setLocalAccessPolicy((path) => FONT_NAMES.has(path))
  configured = true
}

export async function renderPdf(doc: ExportDocument): Promise<Buffer> {
  configure()
  const bytes = await pdfmake.createPdf(pdfDefinition(doc).definition).getBuffer()
  return Buffer.from(bytes)
}
