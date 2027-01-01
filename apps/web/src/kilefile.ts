/**
 * KIHT: FRONTEND. Kile faili avamine ja hoidmine ainult selles brauseris. Siin failis ega mujal kilede koodis ei tohi olla ühtegi
 * päringut, mis faili, selle nime või asukohta edasi annaks: kile võib olla tundlik (Markko 2027-01-01). Seda valvab test „oma kaardikile“.
 * PDF-i avab rakendusega kaasas olev pdf.js. Selle abifailid (kirjad, pildivormingud) laetakse meie serverist alati kõik korraga,
 * et ka päringute järgi ei oleks näha, mida PDF sisaldab.
 */
import type { LngLat } from './plan';
import type { Px } from './kilegeo';

/** Paigutatud kile. `keep` = hoitakse brauseri andmebaasis ka pärast lehe sulgemist; muidu on see ainult mälus. */
export interface Kile { id: string; user: string; name: string; order: number; visible: boolean; opacity: number; keep: boolean; w: number; h: number; px: [Px, Px]; at: [LngLat, LngLat] }
/** Avatud fail. Mitme lehega PDF-ist saab valida lehe. */
export interface Opened { name: string; pages: number; page(n: number): Promise<HTMLCanvasElement>; close(): void }

/** Suurim pilt: pikem külg mahub iga graafikakaardi tekstuuri ja pikslite arv telefoni mällu. */
const MAX_SIDE = 8192, MAX_PX = matchMedia('(pointer: coarse)').matches ? 12e6 : 24e6;
const shrink = (w: number, h: number) => Math.min(1, MAX_SIDE / Math.max(w, h), Math.sqrt(MAX_PX / (w * h)));
export function canvasOf(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

export async function picture(blob: Blob): Promise<HTMLCanvasElement> {
  const b = await createImageBitmap(blob), k = shrink(b.width, b.height), c = canvasOf(b.width * k, b.height * k), ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(b, 0, 0, c.width, c.height);
  b.close();
  return c;
}

const urls = (m: Record<string, unknown>) => Object.entries(m).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url as string] as const);
const PARTS = [
  ...urls(import.meta.glob('../../../node_modules/pdfjs-dist/wasm/{openjpeg,jbig2,qcms_bg}.wasm', { query: '?url', import: 'default', eager: true })),
  ...urls(import.meta.glob('../../../node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}', { query: '?url', import: 'default', eager: true })),
];
let parts: Promise<Map<string, Uint8Array>> | null = null;
const loadParts = () => (parts ??= Promise.all(PARTS.map(async ([name, url]) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(name);
  return [name, new Uint8Array(await r.arrayBuffer())] as const;
})).then((l) => new Map(l), (e) => { parts = null; throw e; }));

async function openPdf(file: File): Promise<Opened> {
  const [pdfjs, { default: PdfWorker }, lib] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker'), loadParts()]);
  class Local { async fetch({ filename }: { filename: string }) { const d = lib.get(filename); if (!d) throw new Error(filename); return d.slice(); } }
  const port = new PdfWorker(), worker = pdfjs.PDFWorker.create({ port });
  const close = () => { void task.destroy(); worker.destroy(); port.terminate(); };
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), worker, useWorkerFetch: false, BinaryDataFactory: Local, enableXfa: false });
  try {
    const doc = await task.promise;
    return { name: file.name, pages: doc.numPages, close, page: async (n) => {
      const page = await doc.getPage(n), one = page.getViewport({ scale: 1 });
      // 300 punkti tollile või nii palju, kui pildi suurim lubatud suurus lubab
      const scale = (300 / 72) * shrink((one.width * 300) / 72, (one.height * 300) / 72), viewport = page.getViewport({ scale }), canvas = canvasOf(Math.floor(viewport.width), Math.floor(viewport.height));
      await page.render({ canvas, viewport }).promise;
      page.cleanup();
      return canvas;
    } };
  } catch (e) { close(); throw e; }
}

/** Avab JPG-, PNG- või PDF-faili. Vigase või muu faili korral viskab vea. */
export async function openFile(file: File): Promise<Opened> {
  const head = new TextDecoder('latin1').decode(await file.slice(0, 1024).arrayBuffer());
  if (head.includes('%PDF-')) return openPdf(file);
  const c = await picture(file);
  return { name: file.name, pages: 1, page: async () => c, close: () => {} };
}

export const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), 'image/webp', 0.92));

// --- Brauseri andmebaas: ainult kiled, mille juures kasutaja valis „Jäta alles“ ---
const STORES = ['info', 'pilt'] as const;
function db<T>(mode: IDBTransactionMode, run: (info: IDBObjectStore, pic: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return new Promise((ok, no) => {
    const o = indexedDB.open('tkm-kiled', 1);
    o.onupgradeneeded = () => { for (const s of STORES) o.result.createObjectStore(s); };
    o.onerror = () => no(o.error);
    o.onsuccess = () => {
      const tx = o.result.transaction([...STORES], mode), r = run(tx.objectStore('info'), tx.objectStore('pilt'));
      tx.oncomplete = () => { o.result.close(); ok(r ? r.result : (undefined as T)); };
      tx.onerror = tx.onabort = () => { o.result.close(); no(tx.error); };
    };
  });
}
export const savedKiled = (user: string) => db<Kile[]>('readonly', (info) => info.getAll()).then((l) => l.filter((k) => k.user === user));
export const savedPicture = (id: string) => db<Blob>('readonly', (_, pic) => pic.get(id));
export const saveKile = (k: Kile, blob?: Blob) => db<void>('readwrite', (info, pic) => { info.put(k, k.id); if (blob) pic.put(blob, k.id); });
export const dropKile = (id: string) => db<void>('readwrite', (info, pic) => { info.delete(id); pic.delete(id); });
