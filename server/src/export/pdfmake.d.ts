// pdfmake 0.3 is used on the server through the few methods below. Its published
// TypeScript types (@types/pdfmake) describe 0.2, whose server API is different, so
// this declares only what renderPdf.ts calls. Methods and versions are from
// https://pdfmake.github.io/docs/0.3/getting-started/server-side/methods/
declare module 'pdfmake' {
  type FontFiles = { normal: string; bold?: string; italics?: string; bolditalics?: string }

  interface PdfDocument {
    getBuffer(): Promise<Uint8Array>
  }

  interface PdfMake {
    addFonts(fonts: Record<string, FontFiles>): void
    // Added in 0.3.6.
    setUrlAccessPolicy(policy: (url: string) => boolean | Promise<boolean>): void
    // Added in 0.3.8.
    setLocalAccessPolicy(policy: (path: string) => boolean): void
    createPdf(definition: Record<string, unknown>): PdfDocument
  }

  const pdfmake: PdfMake
  export default pdfmake
}
