import { fileToBase64, MAX_PDF_BYTES } from '@/lib/files';
// Photos are re-encoded in the browser before upload: a bounded JPEG that fits the upload limit and carries no
// camera metadata such as location. The API strips metadata segments again on its side. Returns base64 without the
// data-URL prefix.
const MAX_SIDE = 1600, MAX_BYTES = 2_400_000;
/** A problem with the photo itself, with a message written for the person; any other error is unexpected. */
export class PhotoError extends Error {}
async function decode(file: File): Promise<CanvasImageSource & { width: number; height: number }> {
 if ('createImageBitmap' in window) return createImageBitmap(file, { imageOrientation: 'from-image' });
 const url = URL.createObjectURL(file);
 try { const image = new Image(); image.src = url; await image.decode(); return image; } finally { URL.revokeObjectURL(url); }
}
/**
 * A photo as a bounded JPEG. `rotation` turns it clockwise in quarter turns (a document page photographed sideways);
 * smaller `maxBytes` lowers the quality until it fits, so several pages fit one upload.
 */
export async function imageForUpload(file: File, { maxSide = MAX_SIDE, maxBytes = MAX_BYTES, rotation = 0 }: { maxSide?: number; maxBytes?: number; rotation?: number } = {}): Promise<string> {
 if (!file.type.startsWith('image/')) throw new PhotoError('Choose a photo (JPEG, PNG or HEIC).');
 let image;
 try { image = await decode(file); } catch { throw new PhotoError('This photo could not be read. Take a new photo or choose a JPEG.'); }
 const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
 const width = Math.round(image.width * scale), height = Math.round(image.height * scale), turns = ((rotation % 4) + 4) % 4;
 const canvas = document.createElement('canvas');
 canvas.width = turns % 2 ? height : width; canvas.height = turns % 2 ? width : height;
 // Null when the browser runs out of canvas memory (older phones).
 const context = canvas.getContext('2d');
 if (!context) throw new PhotoError('This phone couldn’t prepare the photo. Close other apps or tabs and try again.');
 context.translate(canvas.width / 2, canvas.height / 2); context.rotate(turns * Math.PI / 2);
 context.drawImage(image, -width / 2, -height / 2, width, height);
 if ('close' in image) image.close();
 for (const quality of [0.85, 0.7, 0.55, 0.45]) {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (blob && blob.size <= maxBytes) return fileToBase64(blob);
 }
 throw new PhotoError('This photo is too large. Take a new photo with a lower resolution.');
}
export const photoForUpload = (file: File) => imageForUpload(file);
// The same limits as other photographed documents: four pages, each small enough that all fit one upload.
const MAX_PAGES = 4, PAGE_BYTES = 760_000, PAGE_SIDE = 1800;

/** One PDF, or photos of up to four pages in order, as the API's ScanUploadDto takes them. Throws a PhotoError to show by the field. */
export async function pdfOrPhotos(files: File[]): Promise<{ file: string } | { pages: string[] }> {
  const pdfs = files.filter(file => file.type === 'application/pdf');
  if (!files.length) throw new PhotoError('Choose a PDF, or photos of each page.');
  if (pdfs.length && files.length > 1) throw new PhotoError('Choose one PDF, or photos only.');
  if (pdfs.length) { if (pdfs[0].size > MAX_PDF_BYTES) throw new PhotoError('The PDF is larger than 3 MB.'); return { file: await fileToBase64(pdfs[0]) }; }
  if (files.length > MAX_PAGES) throw new PhotoError(`Choose at most ${MAX_PAGES} photos, one per page, or upload a PDF.`);
  const out: string[] = [];
  // One photo at a time: decoding several full-size photos at once can exhaust a phone's memory.
  for (const file of files) out.push(await imageForUpload(file, { maxSide: PAGE_SIDE, maxBytes: PAGE_BYTES }));
  return { pages: out };
}
