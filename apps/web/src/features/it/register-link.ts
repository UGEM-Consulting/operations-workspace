/** Where a link to one of the Accounts register's lists lands: its title, which takes the focus. With nothing in the list the register opens as usual. */
export const listId = (key: string) => `reg-list-${key}`;
export const listHref = (key: 'STILL_ON' | 'BY_HAND') => `/it/accounts-register#${listId(key)}`;
