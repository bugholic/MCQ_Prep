"use client";

import { itemsToText, type PdfTextItem } from "./pdf-lines";

/**
 * Extracts text from a PDF in the browser with pdf.js, rebuilding lines from
 * text-item coordinates (pdf.js returns positioned fragments, not lines).
 */
export async function extractPdfText(file: File, onProgress?: (page: number, total: number) => void): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  const pages: string[] = [];

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const text = itemsToText(content.items.filter((item) => "str" in item) as PdfTextItem[]);

    pages.push(text);
    onProgress?.(p, doc.numPages);
    page.cleanup();
  }
  await task.destroy();
  return pages.join("\n");
}
