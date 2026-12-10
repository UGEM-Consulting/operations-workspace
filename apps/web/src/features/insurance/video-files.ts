// Section 72: the plain rules behind Add video, apart from React so they're unit tested. No imports.

export const MB = 1024 * 1024;
export type VideoType = 'video/mp4' | 'video/quicktime';

/** MP4 or MOV, by the browser's type, or by the name when the browser gives none (some systems leave .mov untyped). Only .mp4 and .mov, as the picker offers. */
export function videoType(file: { name: string; type: string }): VideoType | null {
  if (file.type === 'video/mp4' || file.type === 'video/quicktime') return file.type;
  if (file.type && file.type !== 'application/octet-stream') return null;
  const extension = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase();
  return extension === 'mp4' ? 'video/mp4' : extension === 'mov' ? 'video/quicktime' : null;
}

/** "184 MB", "4.2 MB", "612 KB": what the dialog and the card say about a size. */
export function sizeLabel(bytes: number): string {
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mb = bytes / MB;
  return `${mb < 10 ? Math.round(mb * 10) / 10 : Math.round(mb)} MB`;
}

/** The short name of a file's type, for the chosen file's line: MOV, MP4, AVI. */
export const extensionLabel = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? '').toUpperCase();

/**
 * How many bytes storage has, from a resumable upload's Range header ("bytes=0-8388607" means 8,388,608). No header means
 * nothing arrived yet.
 */
export function receivedFrom(range: string | null): number {
  const match = range ? /^bytes=0-(\d+)$/.exec(range.trim()) : null;
  return match ? Number(match[1]) + 1 : 0;
}

/** "about 40 seconds left", "about 3 minutes left"; nothing while there is no speed yet. */
export function timeLeft(bytesLeft: number, bytesPerSecond: number): string {
  if (!(bytesPerSecond > 0) || bytesLeft <= 0) return '';
  const seconds = bytesLeft / bytesPerSecond;
  if (seconds < 60) return `about ${Math.max(5, Math.round(seconds / 5) * 5)} seconds left`;
  const minutes = Math.round(seconds / 60);
  return minutes === 1 ? 'about a minute left' : `about ${minutes} minutes left`;
}

/** What's wrong with a chosen file before anything is sent: its type, then its size. */
export function chosenProblem(file: { name: string; type: string; size: number }, maxBytes: number): string {
  if (!videoType(file)) return 'This file isn’t an MP4 or MOV video. Only MP4 and MOV videos can be added; they play on every computer and phone. A camera app or the dash camera’s own software can save it as MP4. Photos and PDFs go in with Add.';
  if (file.size > maxBytes) return `This video is ${sizeLabel(file.size)}. The limit is ${sizeLabel(maxBytes)}. Trim it on the phone first (in Photos: Edit, then drag the ends), or record a shorter one.`;
  if (file.size === 0) return 'This file is empty. Choose the video again.';
  return '';
}
