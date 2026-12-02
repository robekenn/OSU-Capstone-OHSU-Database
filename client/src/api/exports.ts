import { appFetch } from './http'

// Word and PDF downloads of one case version (#58). The request needs the sign-in
// token, so the file is fetched here and then saved, instead of being a plain link.

export type ExportFormat = 'docx' | 'pdf'

export const FORMAT_NAMES: Record<ExportFormat, string> = { docx: 'Word', pdf: 'PDF' }

const MEDIA_TYPES: Record<ExportFormat, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
}

// The name the server suggests in Content-Disposition, if it gave a plain one.
export function filenameFrom(header: string | null): string | null {
  const match = /filename="([^"/\\]+)"/.exec(header ?? '')
  return match ? match[1] : null
}

export async function fetchCaseExport(versionId: number, format: ExportFormat): Promise<{ blob: Blob; filename: string }> {
  const name = FORMAT_NAMES[format]
  const response = await appFetch(`/api/case-versions/${versionId}/export?format=${format}`)
  if (response.status === 404) throw new Error('This version no longer exists, so it can\'t be downloaded.')
  if (response.status === 401) throw new Error('Sign in again to download this case.')
  if (response.status === 403) throw new Error('You do not have permission to download this case.')
  if (!response.ok) {
    throw new Error(`Could not create the ${name} file (status ${response.status}). The case was not changed. Please try again.`)
  }
  if (!(response.headers.get('Content-Type') ?? '').startsWith(MEDIA_TYPES[format])) {
    throw new Error(`The server returned something other than a ${name} file.`)
  }
  return {
    blob: await response.blob(),
    filename: filenameFrom(response.headers.get('Content-Disposition')) ?? `case-version-${versionId}.${format}`,
  }
}
