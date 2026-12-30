/**
 * A phone number as pages show it: a US number (10 digits, or 11 starting with 1, with an area code and exchange starting
 * 2–9) as (202) 555-0201, so numbers typed
 * "+15555550101", "202 555 0201" or "+1 469 555 7345" read the same; anything else as it was typed. Display only: what's
 * stored, searched and dialled is unchanged.
 */
export function phoneLabel(value: string): string;
export function phoneLabel(value: string | null | undefined): string | null;
export function phoneLabel(value: string | null | undefined) {
  if (!value) return value ?? null;
  const digits = value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) && !/^\s*\+(?!1)/.test(value) ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : value;
}
/** The link that calls a phone number: digits and a leading +, whatever else was typed. */
export const telHref = (value: string) => `tel:${value.replace(/[^\d+]/g, '')}`;
/** The digits two ways of typing one number share, as the API compares them. */
export const phoneKeyOf = (value: string) => value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
