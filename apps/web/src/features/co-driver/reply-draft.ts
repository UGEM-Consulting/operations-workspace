'use client';
// Section 81 slice 5: Draft a reply. The Co-driver panel asks for the draft; the ticket's reply box (another part of the page) takes it.
import { mutate } from '@/lib/client-api';

export type ReplyLanguage = 'en' | 'ru' | 'ky';
export const REPLY_LANGUAGE: Record<ReplyLanguage, string> = { en: 'English', ru: 'Russian', ky: 'Kyrgyz' };
export interface ReplyResult { useId: string; draft: string; language: ReplyLanguage; group: boolean; sent: string; usedToday: number; daily: number }
/** A draft on its way to the reply box, with what a rewrite needs (Co-driver's answer, as the chat shows it). */
export interface ReplyDraft { ticketId: string; draft: string; language: ReplyLanguage; group: boolean; answer: string; chosen: boolean }

const EVENT = 'co-driver:reply-draft';
/** One more Co-driver question: the draft in the person's language, or in the language picked. Never sent by itself. */
export function draftReply(ticketId: string, answer: string, language?: ReplyLanguage) {
  return mutate<ReplyResult>('co-driver/reply', 'POST', { ticketId, answer, ...(language ? { language } : {}) });
}
export function offerReplyDraft(detail: ReplyDraft) { window.dispatchEvent(new CustomEvent<ReplyDraft>(EVENT, { detail })); }
export function onReplyDraft(listener: (draft: ReplyDraft) => void): () => void {
  const handle = (event: Event) => listener((event as CustomEvent<ReplyDraft>).detail);
  window.addEventListener(EVENT, handle);
  return () => window.removeEventListener(EVENT, handle);
}
