// Extraction de la couche texte d'un PDF dans le navigateur (mode local, sans IA). Chargé à la demande pour ne pas alourdir l'app.
export async function pdfToText(file: Blob, maxPages = 5): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const out: string[] = []
  for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) {
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    let line = ''; let lastY: number | null = null
    for (const it of content.items as { str: string; transform: number[] }[]) {
      const y = it.transform[5]
      if (lastY !== null && Math.abs(y - lastY) > 2) { out.push(line); line = '' }
      line += (line ? ' ' : '') + it.str; lastY = y
    }
    if (line) out.push(line)
  }
  return out.join('\n')
}
