/**
 * Text extraction for uploaded roster PDFs. It runs entirely in the browser:
 * learner names are never sent to an external parsing or AI service.
 */
export const MAX_ROSTER_PDF_BYTES = 10 * 1024 * 1024;
const MAX_ROSTER_PDF_PAGES = 20;

export interface PdfTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Rebuilds visual lines; a wide horizontal gap becomes a tab (column break). */
export function pdfItemsToLines(items: PdfTextItem[]): string[] {
  const lines: { y: number; items: PdfTextItem[] }[] = [];
  for (const item of [...items].filter((entry) => entry.text.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.find((entry) => Math.abs(entry.y - item.y) <= Math.max(2, item.height * 0.4));
    if (line) line.items.push(item);
    else lines.push({ y: item.y, items: [item] });
  }
  return lines.map((line) => {
    let text = '';
    let end = 0;
    for (const item of line.items.sort((a, b) => a.x - b.x)) {
      const gap = item.x - end;
      if (text) text += gap > item.height * 1.5 ? '\t' : gap > item.height * 0.15 ? ' ' : '';
      text += item.text.trim();
      end = item.x + item.width;
    }
    return text;
  });
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function extractRosterPdfText(data: ArrayBuffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const worker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  // Copy: pdf.js may transfer (detach) the buffer it is given.
  const task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) });
  try {
    const document = await task.promise;
    if (document.numPages > MAX_ROSTER_PDF_PAGES) {
      throw new Error(`Roster PDFs are limited to ${MAX_ROSTER_PDF_PAGES} pages.`);
    }
    const lines: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const items = content.items.flatMap((item) => ('str' in item
        ? [{ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height }]
        : []));
      lines.push(...pdfItemsToLines(items));
    }
    return lines.join('\n');
  } finally {
    await task.destroy();
  }
}
