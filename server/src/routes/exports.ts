import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../db.js'
import { buildExport } from '../export/exportModel.js'
import type { ExportDocument, SavedVersion } from '../export/exportModel.js'
import { renderDocx } from '../export/renderDocx.js'
import { renderPdf } from '../export/renderPdf.js'

// GET /api/case-versions/:versionId/export?format=docx|pdf (#58, FR-9)
//
// Downloads one exact version of a case, not necessarily the current one, as a
// Word or PDF file with every template section in order. The route only reads:
// a failed export returns 500 and leaves the case untouched. Files are built per
// request and never stored. Like every /api route except health, it sits behind
// requireInstructor (app.ts), which also sets Cache-Control: private, no-store.

export type Renderer = (doc: ExportDocument) => Promise<Buffer>
type Format = { mediaType: string; extension: string; render: Renderer }

const FORMATS: Record<'docx' | 'pdf', Format> = {
  docx: {
    mediaType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: 'docx',
    render: renderDocx,
  },
  pdf: { mediaType: 'application/pdf', extension: 'pdf', render: renderPdf },
}

const versionId = z
  .string()
  .regex(/^[1-9][0-9]{0,9}$/)
  .transform(Number)
  .refine((id) => id <= 2_147_483_647)

// Anything else, including ?format=docx&format=pdf, is a 400.
const exportQuery = z.object({ format: z.enum(['docx', 'pdf']) })

// An ASCII file name built from the title: "synthetic-sepsis-case-v3.docx".
export function exportFilename(title: string, versionNumber: number, extension: string): string {
  const slug = title.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '')
  return `${slug || 'case'}-v${versionNumber}.${extension}`
}

export function exportsRouter(renderers: Partial<Record<keyof typeof FORMATS, Renderer>> = {}) {
  const router = Router()

  router.get('/:versionId/export', async (req, res, next) => {
    const id = versionId.safeParse(req.params.versionId)
    const query = exportQuery.safeParse(req.query)
    if (!id.success || !query.success) {
      const fields = [...(id.success ? [] : ['versionId']), ...(query.success ? [] : ['format'])]
      res.status(400).json({ error: 'invalid_request', fields })
      return
    }

    let version: SavedVersion | undefined
    try {
      // Read-only. Versions don't store their own title yet, so an older version
      // is exported under the case's current title.
      const result = await pool.query<SavedVersion>(
        `SELECT c.id AS "caseId", c.title, v.version_number AS "versionNumber", v.status,
                v.created_at AS "createdAt", v.content
           FROM case_version v
           JOIN sim_case c ON c.id = v.case_id
          WHERE v.id = $1`,
        [id.data],
      )
      version = result.rows[0]
    } catch (error) {
      next(error)
      return
    }
    if (!version) {
      res.status(404).json({ error: 'not_found' })
      return
    }

    const format = FORMATS[query.data.format]
    let file: Buffer
    try {
      file = await (renderers[query.data.format] ?? format.render)(buildExport(version, new Date()))
    } catch {
      // Never log the error itself: it can quote case content.
      console.error('Case export failed', { versionId: id.data, format: query.data.format })
      res.status(500).json({ error: 'export_failed' })
      return
    }

    res.set({
      'Content-Type': format.mediaType,
      'Content-Disposition': `attachment; filename="${exportFilename(version.title, version.versionNumber, format.extension)}"`,
      'Content-Length': String(file.length),
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(file)
  })

  return router
}
