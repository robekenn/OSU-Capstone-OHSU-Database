import { inflateRawSync } from 'node:zlib'

// Test helper: reads word/document.xml out of a .docx (a ZIP file) and returns its
// paragraphs as plain text, so tests can check what an export says and in what order.
// Line breaks come back as "\n" and tabs (write-in lines) as "\t".

function entries(zip: Buffer): Map<string, Buffer> {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  if (end < 0) throw new Error('Not a ZIP file')
  const count = zip.readUInt16LE(end + 10)
  let offset = zip.readUInt32LE(end + 16)
  const files = new Map<string, Buffer>()
  for (let index = 0; index < count; index += 1) {
    const method = zip.readUInt16LE(offset + 10)
    const size = zip.readUInt32LE(offset + 20)
    const nameLength = zip.readUInt16LE(offset + 28)
    const skip = nameLength + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32)
    const local = zip.readUInt32LE(offset + 42)
    const name = zip.toString('utf8', offset + 46, offset + 46 + nameLength)
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    const data = zip.subarray(start, start + size)
    files.set(name, method === 8 ? inflateRawSync(data) : data)
    offset += 46 + skip
  }
  return files
}

export function docxFile(zip: Buffer, name: string): string {
  const file = entries(zip).get(name)
  if (!file) throw new Error(`${name} is missing`)
  return file.toString('utf8')
}

const XML_ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&apos;': "'" }

export function docxParagraphs(zip: Buffer): string[] {
  return [...docxFile(zip, 'word/document.xml').matchAll(/<w:p\/>|<w:p[ >][\s\S]*?<\/w:p>/g)].map(([paragraph]) =>
    [...paragraph.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:br\/>|<w:tab\/>/g)]
      .map(([tag, text]) => {
        if (tag === '<w:br/>') return '\n'
        if (tag === '<w:tab/>') return '\t'
        return text.replace(/&(lt|gt|amp|quot|apos);/g, (entity) => XML_ENTITIES[entity])
      })
      .join(''))
}
