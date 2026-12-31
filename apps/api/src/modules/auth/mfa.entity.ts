import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
/** TOTP: an authenticator app. EMAIL: single-use codes sent to the account email (never for administrators). */
export enum MfaMethod { TOTP = 'TOTP', EMAIL = 'EMAIL' }
// Staff two-step verification. TOTP secrets are AES-256-GCM ciphertext; recovery codes are Argon2id hashes.
@Entity('staff_mfa')
export class StaffMfa {
  @PrimaryColumn('uuid') userId!: string;
  @Column({ type: 'varchar', length: 10, default: MfaMethod.TOTP }) method!: MfaMethod;
  // NULL for email codes.
  @Column({ type: 'text', nullable: true, select: false }) secretCiphertext!: string | null;
  // NULL while enrolment awaits its first confirming code.
  @Column({ type: 'timestamptz', nullable: true }) confirmedAt!: Date | null;
  // Highest accepted TOTP time step; codes for this or earlier steps are replays.
  @Column({ type: 'bigint', nullable: true, select: false }) lastUsedStep!: string | null;
  // A new authenticator being set up while this one stays in use (NewAuthenticator1793120000000), until its first code is confirmed.
  @Column({ type: 'text', nullable: true, select: false }) pendingSecretCiphertext!: string | null;
  @Column({ type: 'timestamptz', nullable: true, select: false }) pendingCreatedAt!: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updatedAt!: Date;
}
@Entity('staff_mfa_recovery_codes')
export class StaffRecoveryCode {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column('uuid') userId!: string;
  @Column({ type: 'text', select: false }) codeHash!: string;
  @Column({ type: 'timestamptz', nullable: true }) usedAt!: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
}
export enum SecurityEventType {
  MFA_ENROLLED = 'MFA_ENROLLED', MFA_DISABLED = 'MFA_DISABLED', MFA_RESET_BY_ADMIN = 'MFA_RESET_BY_ADMIN',
  MFA_RECOVERY_CODE_USED = 'MFA_RECOVERY_CODE_USED', MFA_RECOVERY_CODES_REGENERATED = 'MFA_RECOVERY_CODES_REGENERATED',
  MFA_LOCKED_OUT = 'MFA_LOCKED_OUT', MFA_POLICY_CHANGED = 'MFA_POLICY_CHANGED', MFA_AUTHENTICATOR_REPLACED = 'MFA_AUTHENTICATOR_REPLACED',
  // Account administration (actor = administrator) and self-service password changes. Field names only, never values, but for the
  // roles (created as, from and to) and on or off (section 92).
  USER_CREATED = 'USER_CREATED', USER_ROLE_CHANGED = 'USER_ROLE_CHANGED', USER_STATUS_CHANGED = 'USER_STATUS_CHANGED',
  USER_EMAIL_CHANGED = 'USER_EMAIL_CHANGED', USER_NAME_CHANGED = 'USER_NAME_CHANGED', USER_PASSWORD_SET = 'USER_PASSWORD_SET',
  PASSWORD_CHANGED = 'PASSWORD_CHANGED',
  // Section 67: marked or unmarked as the emergency administrator; a lock cleared early by an administrator.
  USER_EMERGENCY_CHANGED = 'USER_EMERGENCY_CHANGED', MFA_UNLOCKED = 'MFA_UNLOCKED', EMERGENCY_SIGN_IN = 'EMERGENCY_SIGN_IN',
  // Saved countersigning signature: saved or replaced, deleted by its owner, or cleared by an account change.
  STAFF_SIGNATURE_SAVED = 'STAFF_SIGNATURE_SAVED', STAFF_SIGNATURE_DELETED = 'STAFF_SIGNATURE_DELETED', STAFF_SIGNATURE_CLEARED = 'STAFF_SIGNATURE_CLEARED',
  // Devices that skip the sign-in code for 30 days: one trusted, or one or all forgotten (count only; replacedOther when this
  // browser's earlier cookie belonged to someone else).
  TRUSTED_DEVICE_ADDED = 'TRUSTED_DEVICE_ADDED', TRUSTED_DEVICE_FORGOTTEN = 'TRUSTED_DEVICE_FORGOTTEN',
  // A sign-in that skipped the code on a trusted device. Kept after the device is forgotten, for looking back after an incident.
  TRUSTED_DEVICE_USED = 'TRUSTED_DEVICE_USED',
  // Section 71 part 1, Sign in with Google: linking, unlinking and a refused Google sign-in (a reason, the Google account's
  // domain at most; never a token, the Google subject or an email).
  GOOGLE_LINKED = 'GOOGLE_LINKED', GOOGLE_UNLINKED = 'GOOGLE_UNLINKED', GOOGLE_SIGN_IN_REFUSED = 'GOOGLE_SIGN_IN_REFUSED',
  // View-only access given, taken away or changed (section 39): departments added and removed, and where files changed.
  USER_VIEW_ACCESS_CHANGED = 'USER_VIEW_ACCESS_CHANGED',
  // Section 102: Can also run load recoveries turned on or off, and why when it wasn't chosen (the role changed, they stopped leading, they left).
  USER_RECOVERIES_CHANGED = 'USER_RECOVERIES_CHANGED',
  // Section 83 slice 2: Add to or Remove from a Dispatch group on Compared with Google, on the staff member it changed (or on
  // the one who pressed it, when nobody here holds the email): add or remove, the result, the domain and MC, Google's request
  // number; never the email or the group's address.
  GOOGLE_GROUP_CHANGED = 'GOOGLE_GROUP_CHANGED',
  // Section 92: an administrator closed every way into someone's account (which ones, and how many trusted devices), or signed
  // them out everywhere (how many trusted devices).
  ACCOUNT_SECURED = 'ACCOUNT_SECURED', SIGNED_OUT_EVERYWHERE = 'SIGNED_OUT_EVERYWHERE',
  // Section 104: a sign-up link for new staff shared, or cancelled before anyone used it, on the administrator who did it: the role only.
  SIGN_UP_LINK_SHARED = 'SIGN_UP_LINK_SHARED', SIGN_UP_LINK_CANCELLED = 'SIGN_UP_LINK_CANCELLED',
  // 10 wrong passwords within 15 minutes, at most once a day for an account: never where they were typed.
  MANY_WRONG_PASSWORDS = 'MANY_WRONG_PASSWORDS',
  // Settings, on the administrator who changed them (user and actor alike): the main company's Google and RingCentral, and one MC's
  // connection. Ids, field names, switches, counts and the MC's domain; never a key, a credential or the group's address.
  GOOGLE_SETTINGS_CHANGED = 'GOOGLE_SETTINGS_CHANGED', RC_SETTINGS_CHANGED = 'RC_SETTINGS_CHANGED',
  GOOGLE_CONNECTION_ADDED = 'GOOGLE_CONNECTION_ADDED', GOOGLE_CONNECTION_KEY_REPLACED = 'GOOGLE_CONNECTION_KEY_REPLACED',
  GOOGLE_CONNECTION_CHANGED = 'GOOGLE_CONNECTION_CHANGED', GOOGLE_CONNECTION_REMOVED = 'GOOGLE_CONNECTION_REMOVED',
  RC_CONNECTION_ADDED = 'RC_CONNECTION_ADDED', RC_CONNECTION_CHANGED = 'RC_CONNECTION_CHANGED',
  RC_CREDENTIALS_REPLACED = 'RC_CREDENTIALS_REPLACED', RC_CONNECTION_REMOVED = 'RC_CONNECTION_REMOVED',
}
/** Only the person themselves can do these: the actor is always them. */
export const OWN_TWO_STEP = [SecurityEventType.MFA_ENROLLED, SecurityEventType.MFA_AUTHENTICATOR_REPLACED, SecurityEventType.MFA_RECOVERY_CODES_REGENERATED,
  SecurityEventType.MFA_DISABLED, SecurityEventType.MFA_RECOVERY_CODE_USED];
// Metadata only: never codes, secrets, session identifiers or addresses.
@Entity('staff_security_events')
export class StaffSecurityEvent {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column('uuid') userId!: string;
  @Column({ type: 'uuid', nullable: true }) actorId!: string | null;
  @Column({ type: 'varchar', length: 40 }) type!: SecurityEventType;
  @Column({ type: 'jsonb', default: {} }) metadata!: Record<string, string | number | boolean | null | string[]>;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
}
export enum MfaPolicy { ADMINS = 'ADMINS', ALL_STAFF = 'ALL_STAFF' }
@Entity('staff_security_settings')
export class StaffSecuritySettings {
  @PrimaryColumn({ type: 'smallint', default: 1 }) id!: number;
  @Column({ type: 'varchar', length: 20, default: MfaPolicy.ADMINS }) mfaRequiredFor!: MfaPolicy;
  @Column({ type: 'uuid', nullable: true }) updatedById!: string | null;
  @UpdateDateColumn({ type: 'timestamptz' }) updatedAt!: Date;
}
