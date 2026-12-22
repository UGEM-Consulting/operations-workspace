/**
 * What Reset two-step verification leads to, by whether the sign-in will ask for it again: only people it's required for are
 * made to set it up; anyone else signs in without a code until they turn it on; an account that is off can't sign in.
 */
export function resetWords(person: { required: boolean; status: string }, name: string) {
  if (person.status !== 'ACTIVE') return { dialog: `Two-step verification will be removed. ${name}’s account is off, so they can’t sign in.`, toast: `${name}’s account is off, so they can’t sign in.` };
  return person.required
    ? { dialog: `${name} will be signed out everywhere and asked to set it up again at their next sign-in.`, toast: `${name} sets it up again at their next sign-in.` }
    : { dialog: `${name} will be signed out everywhere. It’s optional for them, so they can sign in without a code until they turn it on again.`, toast: `${name} can sign in without a code until they turn it on again.` };
}
