import { getDocument, PDFWorker } from "pdfjs-dist/legacy/build/pdf.mjs";
import PdfWorker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker";

export interface Sheet {
  canvas: HTMLCanvasElement;
  /** What is written on it, for screen readers. */
  text: string;
}

/** Wide enough to stay sharp when someone zooms in on a phone. */
const WIDE = 1632;

/** Draws every page of a PDF, so that it can be read where a browser will not show one. */
export async function drawPdf(url: string): Promise<Sheet[]> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`The PDF answered ${answer.status}`);
  const data = new Uint8Array(await answer.arrayBuffer());
  const worker = new PdfWorker();
  const task = getDocument({ data, worker: PDFWorker.create({ port: worker }) });
  try {
    // A worker that cannot start says nothing to the library, which would wait for ever.
    const broken = new Promise<never>((_, reject) => (worker.onerror = () => reject(new Error("The PDF reader did not start"))));
    const pdf = await Promise.race([task.promise, broken]);
    const sheets: Sheet[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: WIDE / page.getViewport({ scale: 1 }).width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const { items } = await page.getTextContent();
      sheets.push({ canvas, text: items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : "") : "")).join("") });
    }
    return sheets;
  } finally {
    await task.destroy();
    worker.terminate();
  }
}
