'use client';
// Section 81 slice 5: Draft a reply. The Co-driver panel asks for the draft; the ticket's Answer box (another part of the page) takes it.
import { mutate } from '@/lib/client-api';

export type ReplyLanguage = 'en' | 'ru' | 'ky';
export const REPLY_LANGUAGE: Record<ReplyLanguage, string> = { en: 'English', ru: 'Russian', ky: 'Kyrgyz' };
export interface ReplyResult { useId: string; draft: string; language: ReplyLanguage; group: boolean; sent: string; usedToday: number; daily: number }
/** A draft on its way to the Answer box, with what a rewrite needs (Co-driver's answer, as the chat shows it). */
export interface ReplyDraft { ticketId: string; draft: string; language: ReplyLanguage; group: boolean; answer: string; chosen: boolean }
/** What the ticket page did with it: put it in the box, or asked first because the box held IT's own words. */
export type ReplyPlaced = 'placed' | 'offered';

const EVENT = 'co-driver:reply-draft';
/** One more Co-driver question: the draft in the person's language, or in the language picked. Never sent by itself. */
export function draftReply(ticketId: string, answer: string, language?: ReplyLanguage) {
  return mutate<ReplyResult>('co-driver/reply', 'POST', { ticketId, answer, ...(language ? { language } : {}) });
}
/** Hands the draft to the ticket page and says what it did with it; null when that ticket's page isn't open to take it. */
export function offerReplyDraft(draft: ReplyDraft): ReplyPlaced | null {
  const detail: { draft: ReplyDraft; placed: ReplyPlaced | null } = { draft, placed: null };
  // Dispatching runs the listener at once, so its answer is there when this returns.
  window.dispatchEvent(new CustomEvent(EVENT, { detail }));
  return detail.placed;
}
export function onReplyDraft(listener: (draft: ReplyDraft) => ReplyPlaced | null): () => void {
  const handle = (event: Event) => { const detail = (event as CustomEvent<{ draft: ReplyDraft; placed: ReplyPlaced | null }>).detail; detail.placed = listener(detail.draft); };
  window.addEventListener(EVENT, handle);
  return () => window.removeEventListener(EVENT, handle);
}
