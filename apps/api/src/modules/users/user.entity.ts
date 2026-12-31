import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
// TEAM_LEAD: a dispatcher who leads a team, linked to their dispatch member record (dispatch_members.accountUserId).
// SAFETY_*: the Safety department onboarding drivers (manager decides, lead screens, staff own approved drivers).
// VIEWER: View only (section 39), someone with no department job here who reads the departments staff_view_access gives them.
export enum Role { SYSTEM_ADMIN = 'SYSTEM_ADMIN', DISPATCHER_MANAGER = 'DISPATCHER_MANAGER', IT_SPECIALIST = 'IT_SPECIALIST', TEAM_LEAD = 'TEAM_LEAD',
  SAFETY_MANAGER = 'SAFETY_MANAGER', SAFETY_LEAD = 'SAFETY_LEAD', SAFETY_STAFF = 'SAFETY_STAFF', VIEWER = 'VIEWER',
  GENERAL_MANAGER = 'GENERAL_MANAGER', INSURANCE_CLAIMS_MANAGER = 'INSURANCE_CLAIMS_MANAGER',
  RECOVERY_MANAGER = 'RECOVERY_MANAGER' }
// RECOVERY_MANAGER (section 98): load recoveries and their amounts, nothing else.
// INSURANCE_CLAIMS_MANAGER (section 50): claims, insurance policies, claim reports from Telegram and the company documents.
// GENERAL_MANAGER (section 51): does what a dispatch manager, the Safety Director and the claims manager do, for every record,
// sees drug and alcohol test results (as the designated employer representative) and SSNs, and reads IT tasks; never staff
// accounts, Settings or the deleting switch. everyRecord: roles whose scope is every record, not only their own.
/** Who works claims, policies and company documents (section 50): the manager, the GM and administrators. */
export const CLAIMS_ROLES = [Role.SYSTEM_ADMIN, Role.GENERAL_MANAGER, Role.INSURANCE_CLAIMS_MANAGER];
/** The roles that work on load recoveries (section 98); never the emergency administrator, whom the service refuses. Someone else can too: runsLoadRecovery below. */
export const LOAD_RECOVERY_ROLES = [Role.SYSTEM_ADMIN, Role.GENERAL_MANAGER, Role.RECOVERY_MANAGER];
/** Who reports a stopped load, reads its recovery without amounts and adds notes; a team lead only their dispatchers' (readers.service.ts). */
export const LOAD_RECOVERY_READERS = [Role.DISPATCHER_MANAGER, Role.TEAM_LEAD, Role.SAFETY_MANAGER, Role.SAFETY_LEAD, Role.SAFETY_STAFF];
/** Of those, the only ones told why a driver can't go on, which can be about their health. */
export const SAFETY_READERS = [Role.SAFETY_MANAGER, Role.SAFETY_LEAD, Role.SAFETY_STAFF];
/**
 * Section 104: the roles a sign-up link can be for. The others are added by hand: an administrator, the GM and IT can open or change other people's
 * accounts, a team lead needs a dispatcher record, and what View only sees has to be chosen first. A test fails until a new role is on one side.
 */
export const SIGN_UP_ROLES = [Role.DISPATCHER_MANAGER, Role.SAFETY_MANAGER, Role.SAFETY_LEAD, Role.SAFETY_STAFF, Role.INSURANCE_CLAIMS_MANAGER, Role.RECOVERY_MANAGER];
export const BY_HAND_ROLES = [Role.SYSTEM_ADMIN, Role.GENERAL_MANAGER, Role.IT_SPECIALIST, Role.TEAM_LEAD, Role.VIEWER];
/** A staff account, as far as the two rules below need it. */
type RecoveryPerson = Pick<User, 'role' | 'runsLoadRecoveries'>;
/** Section 102: the roles "Can also run load recoveries" can be ticked for are those who only read them without it. */
export const canAlsoRunRecoveries = (role: Role) => LOAD_RECOVERY_READERS.includes(role);
/**
 * A recovery manager, by role or by the tick (section 102): who gets Load recovery's alerts, needs two-step verification and can't clear text in
 * an approval of their own. Never the GM or an administrator. In SQL: RECOVERY_ALERT_RECIPIENTS_SQL, which a test keeps the same.
 */
export const isRecoveryManager = (user: RecoveryPerson) => user.role === Role.RECOVERY_MANAGER || (user.runsLoadRecoveries && canAlsoRunRecoveries(user.role));
/** Who works on load recoveries: a recovery manager, the GM or an everyday administrator. It decides access, the menu's number and which page they get. */
export const runsLoadRecovery = (user: RecoveryPerson & Pick<User, 'status' | 'emergency'>) => user.status === UserStatus.ACTIVE && !user.emergency && (LOAD_RECOVERY_ROLES.includes(user.role) || isRecoveryManager(user));
/** Section 81 slice 6: who gets Co-driver for staff ("Ask IT how"): staff with a sign-in, never IT or administrators (IT's own Co-driver), the GM, View only or the claims manager. */
export const STAFF_CO_DRIVER_ROLES = [Role.DISPATCHER_MANAGER, Role.TEAM_LEAD, Role.SAFETY_MANAGER, Role.SAFETY_LEAD, Role.SAFETY_STAFF];
export const everyRecord = (role: Role) => role === Role.SYSTEM_ADMIN || role === Role.GENERAL_MANAGER;
/**
 * Safety's leaders for alerts (section 51): the Safety Director and the GM get the Monday summary and, for a driver or unit
 * with no Safety Manager of their own, the daily reminders, truck group changes and Safety's bell notices.
 */
export const SAFETY_LEADERS = [Role.SAFETY_MANAGER, Role.GENERAL_MANAGER];
export const SAFETY_LEADERS_SQL = `('SAFETY_MANAGER','GENERAL_MANAGER')`;
/**
 * Claims alerts go to every active claims manager or, while there is none, to every active GM (whose work it is then), as a
 * WHERE condition on users u. Checked when the alert is queued and again when it is sent.
 */
export const CLAIMS_ALERT_RECIPIENTS_SQL = `u.status = 'ACTIVE' AND (u.role::text = 'INSURANCE_CLAIMS_MANAGER' OR (u.role::text = 'GENERAL_MANAGER'
 AND NOT EXISTS(SELECT 1 FROM users c WHERE c.role::text = 'INSURANCE_CLAIMS_MANAGER' AND c.status = 'ACTIVE')))`;
/**
 * IT people (the user's decisions 2026-12-09 and 2026-12-10, after one person turned out to be IT and the only administrator,
 * and staging showed alerts reaching nobody): IT's alerts go to every active IT specialist and, while no active IT specialist
 * has connected Telegram, to every active everyday administrator too, so they reach someone who can act. A WHERE condition
 * on users u, checked when an alert is queued and again when it is sent.
 */
export const IT_ALERT_RECIPIENTS_SQL = `u.status = 'ACTIVE' AND (u.role::text = 'IT_SPECIALIST' OR (u.role::text = 'SYSTEM_ADMIN' AND NOT u.emergency
 AND NOT EXISTS(SELECT 1 FROM users i JOIN staff_telegram_links l ON l."userId" = i.id WHERE i.role::text = 'IT_SPECIALIST' AND i.status = 'ACTIVE')))`;
/** Who is told when the emergency administrator signs in: every other active administrator. */
export const EMERGENCY_ALERT_RECIPIENTS_SQL = `u.status = 'ACTIVE' AND u.role::text = 'SYSTEM_ADMIN' AND NOT u.emergency`;
/** Overdue IT removals are escalated to every active GM (the user's agreement 2026-12-09, as cover while IT is away). */
export const GM_ESCALATION_SQL = `u.status = 'ACTIVE' AND u.role::text = 'GENERAL_MANAGER'`;
/** Section 98: who gets Load recovery's messages while their Telegram group can't: every active recovery manager, by role or by the tick (isRecoveryManager). */
export const RECOVERY_ALERT_RECIPIENTS_SQL = `u.status = 'ACTIVE' AND (u.role::text = 'RECOVERY_MANAGER' OR (u."runsLoadRecoveries" AND u.role::text IN (${LOAD_RECOVERY_READERS.map(role => `'${role}'`).join(',')})))`;
export enum UserStatus { ACTIVE = 'ACTIVE', INACTIVE = 'INACTIVE' }
@Entity('users')
@Index('users_email_lower_unique', { synchronize: false })
export class User {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ length: 100 }) firstName!: string;
  @Column({ length: 100 }) lastName!: string;
  @Column({ length: 254 }) email!: string;
  @Column({ type: 'text', nullable: true, select: false }) passwordHash!: string | null;
  @Column({ type: 'enum', enum: Role, enumName: 'user_role' }) role!: Role;
  @Column({ type: 'enum', enum: UserStatus, enumName: 'user_status', default: UserStatus.ACTIVE }) status!: UserStatus;
  @Column({ default: 1, select: false }) authVersion!: number;
  // Set when an administrator chose the password; sign-in then requires a new one before any staff access.
  @Column({ default: false }) mustChangePassword!: boolean;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updatedAt!: Date;
  @Column({ type: 'timestamptz', nullable: true }) lastLoginAt!: Date | null;
  /** The emergency administrator (section 67): never used day to day, skipped by pickers and alerts, its sign-ins alert the others. */
  @Column({ type: 'boolean', default: false }) emergency!: boolean;
  /** Can also run load recoveries (section 102): counts only for the roles it is offered to, so read it through isRecoveryManager. */
  @Column({ type: 'boolean', default: false }) runsLoadRecoveries!: boolean;
}
export function publicUser(user: User) {
  return { id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, role: user.role, status: user.status, createdAt: user.createdAt, updatedAt: user.updatedAt, lastLoginAt: user.lastLoginAt, emergency: user.emergency,
    runsLoadRecoveries: user.runsLoadRecoveries && canAlsoRunRecoveries(user.role) };
}
