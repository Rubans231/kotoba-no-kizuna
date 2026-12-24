import type { TextItem } from 'pdfjs-dist/types/src/display/api';

/** File types that can be read as material. */
export const MATERIAL_TYPES = '.pdf,.txt,.md,.markdown,.csv,.tsv,.srt,.vtt,.tex,.html,.htm';

async function readPdf(file: File): Promise<string> {
  // Large, so only loaded when there is a PDF.
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const document = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= document.numPages; n++) {
    const { items } = await (await document.getPage(n)).getTextContent();
    pages.push(items.map((item) => ('str' in item ? (item as TextItem).str + ((item as TextItem).hasEOL ? '\n' : '') : '')).join(''));
  }
  await document.loadingTask.destroy();
  return pages.join('\n\n');
}

/** The text of a file the player opened. */
export async function readMaterialFile(file: File): Promise<string> {
  const isPdf = file.name.toLowerCase().endsWith('.pdf');
  let text = isPdf ? await readPdf(file) : await file.text();
  if (/\.html?$/i.test(file.name)) text = new DOMParser().parseFromString(text, 'text/html').body.innerText;
  text = text.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!text) throw new Error(isPdf ? `${file.name} has no text. Scanned pages are pictures and can't be read.` : `${file.name} is empty.`);
  return text;
}
