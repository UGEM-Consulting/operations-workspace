// A staff password as the API takes it (StaffPassword in users.dto.ts there), for every form where someone chooses their own.
export const PASSWORD_RULE = 'Use 12–128 characters. A passphrase of several unrelated words works well.';
export const PASSWORDS_DIFFER = 'The passwords do not match.';
export const passwordFits = (password: string) => password.length >= 12 && password.length <= 128;
