/**
 * What the API says about a row of a file, for a form that adds one person: there is no row to leave out, nothing to choose
 * from beside it, and nobody was added. A sentence this doesn't know stays as it is.
 */
export const forOnePerson = (problems: string[] | undefined) => (problems ?? []).join(' ')
  .replaceAll('This row is left out.', 'Nobody was added.')
  .replaceAll('Left out unless you say they’re different people.', 'They’re added only if you say they’re different people.')
  .replaceAll('Choose if they came back.', 'If they came back, use that person’s page instead.');
