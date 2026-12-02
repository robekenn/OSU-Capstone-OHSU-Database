import React from 'react'
import { fetchCaseExport, FORMAT_NAMES } from '../api/exports'
import type { ExportFormat } from '../api/exports'

// Download Word / Download PDF for the version shown on the case detail page (#58).

function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  // Give the browser a moment to start the download before freeing the file.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function CaseExport({ versionId }: { versionId: number }) {
  const [busy, setBusy] = React.useState<ExportFormat | null>(null)
  const [status, setStatus] = React.useState('')
  const [error, setError] = React.useState('')

  async function download(format: ExportFormat) {
    setBusy(format)
    setError('')
    setStatus(`Preparing the ${FORMAT_NAMES[format]} file…`)
    try {
      const { blob, filename } = await fetchCaseExport(versionId, format)
      saveFile(blob, filename)
      setStatus(`Downloaded ${filename}.`)
    } catch (caught) {
      setStatus('')
      setError(caught instanceof Error ? caught.message : 'Could not download the file.')
    } finally {
      setBusy(null)
    }
  }

  return <div className="case-export">
    <div className="case-actions">
      {(['docx', 'pdf'] as const).map((format) => (
        <button key={format} type="button" disabled={busy !== null} onClick={() => void download(format)}>
          Download {FORMAT_NAMES[format]}
        </button>
      ))}
    </div>
    <p role="status">{status}</p>
    {error && <p role="alert">{error}</p>}
  </div>
}
