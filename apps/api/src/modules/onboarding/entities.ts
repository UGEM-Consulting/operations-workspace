export interface EmploymentAssignments { mcName: string; teamLead: string; jobTitle: string; }
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { SupportType } from '../dispatch/dispatch.entity';
export const APPLICATION_STATUSES = ['INVITED', 'DRAFT', 'SUBMITTED', 'CHANGES_REQUESTED', 'RESUBMITTED', 'APPROVED', 'REJECTED'] as const;
export type ApplicationStatus = typeof APPLICATION_STATUSES[number];
export const CORRECTION_FIELDS = ['firstName', 'lastName', 'personalPhoneNumber', 'workPhoneNumber', 'preferredAmericanFirstName', 'preferredAmericanLastName', 'telegram', 'mcName', 'teamLead', 'jobTitle'] as const;
export type CorrectionField = typeof CORRECTION_FIELDS[number];
// Photos and document signatures are not answer fields, but managers can request them in a correction.
export const DOCUMENT_ITEMS = ['selfiePhoto', 'idPhoto', 'documents'] as const;
/** Returning applicants (section 42): applications not decided yet, which they may come back to while their time lasts. */
export const UNDECIDED_STATUSES = ['DRAFT', 'SUBMITTED', 'RESUBMITTED', 'CHANGES_REQUESTED'] as const;
/** The days Give more time offers (section 42). */
export const MORE_TIME_DAYS = [7, 14, 30] as const;
export type DocumentItem = typeof DOCUMENT_ITEMS[number];
export const REQUESTABLE_ITEMS = [...CORRECTION_FIELDS, ...DOCUMENT_ITEMS] as const;
export type RequestableItem = CorrectionField | DocumentItem;
export type DecisionType = 'APPROVE' | 'REQUEST_CHANGES' | 'REJECT';
export interface ApplicationFields { firstName?: string; lastName?: string; personalPhoneNumber?: string; workPhoneNumber?: string; preferredAmericanFirstName?: string; preferredAmericanLastName?: string; telegram?: string; mcName?: string; teamLead?: string; jobTitle?: string; }
@Entity('invitations')
export class Invitation {
 @PrimaryGeneratedColumn('uuid') id!: string;
 @Column('uuid') managerId!: string;
 @Column('varchar', { nullable: true }) email!: string | null;
 @Column('varchar', { nullable: true }) expectedEmail!: string | null;
 @Column({ select: false }) tokenHash!: string;
 @Column('varchar', { nullable: true }) mcName!: string | null;
 @Column('varchar', { nullable: true }) teamLead!: string | null;
 @Column('varchar', { nullable: true }) jobTitle!: string | null;
 // DISPATCHER (default) or SUPPORT, who assists one dispatcher or one whole team (the manager's choice, confirmed at approval).
 @Column('varchar', { default: 'DISPATCHER' }) position!: 'DISPATCHER' | 'SUPPORT';
 @Column('uuid', { nullable: true }) supportsMemberId!: string | null;
 @Column('uuid', { nullable: true }) supportsTeamId!: string | null;
 // What someone with position SUPPORT is called: SUPPORT or UPDATER. The manager's choice, confirmed at approval.
 @Column('varchar', { default: 'SUPPORT' }) supportType!: SupportType;
 // A catch-up link: this is someone already working here, bringing their paperwork up to date. Never an application for a job.
 @Column('uuid', { nullable: true }) catchUpMemberId!: string | null;
 @Column() telegramRequired!: boolean;
 @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
 @Column('timestamptz') expiresAt!: Date;
 @Column('timestamptz', { nullable: true }) openedAt!: Date | null;
 @Column('timestamptz', { nullable: true }) consumedAt!: Date | null;
 @Column('timestamptz', { nullable: true }) revokedAt!: Date | null;
 @Column('timestamptz', { nullable: true }) completedAt!: Date | null;
 // Section 82: a manager let a different person send with a phone that belongs to someone here now (letThroughMemberId), for that
 // one phone (the number as the application holds it, and its keyed hash, never sent out) until undone.
 @Column('uuid', { nullable: true }) letThroughBy!: string | null;
 @Column('uuid', { nullable: true }) letThroughMemberId!: string | null;
 @Column('varchar', { nullable: true }) letThroughPhone!: string | null;
 @Column('varchar', { nullable: true, select: false }) letThroughHash!: string | null;
 @Column('timestamptz', { nullable: true }) letThroughAt!: Date | null;
}
@Entity('dispatcher_applications')
export class DispatcherApplication {
 @PrimaryGeneratedColumn('uuid') id!: string;
 @Column('uuid') invitationId!: string;
 @Column('uuid') assignedManagerId!: string;
 @Column('varchar') status!: ApplicationStatus;
 @Column('jsonb', { default: {} }) fields!: ApplicationFields;
 @Column({ default: 0 }) version!: number;
 @Column('timestamptz') applicantAccessUntil!: Date;
 @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
 @UpdateDateColumn({ type: 'timestamptz' }) updatedAt!: Date;
 @Column('timestamptz', { nullable: true }) submittedAt!: Date | null;
}
@Entity('applicant_challenges')
export class ApplicantChallenge {
 @PrimaryGeneratedColumn('uuid') id!: string;
 @Column('uuid', { nullable: true }) invitationId!: string | null;
 @Column() resume!: boolean;
 @Column('varchar', { nullable: true }) email!: string | null;
 @Column('varchar', { nullable: true, select: false }) codeHash!: string | null;
 @Column('timestamptz') expiresAt!: Date;
 @Column('timestamptz', { nullable: true }) consumedAt!: Date | null;
}
@Entity('application_activity')
export class ApplicationActivity {
 @PrimaryGeneratedColumn('uuid') id!: string;
 @Column('uuid') invitationId!: string;
 @Column('uuid', { nullable: true }) actorId!: string | null;
 @Column() event!: string;
 @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
}

@Entity('application_reviews')
export class ApplicationReview {
 @PrimaryGeneratedColumn('uuid') id!: string;
 @Column('uuid') applicationId!: string;
 @Column('uuid') reviewerId!: string;
 @Column('varchar') decisionType!: DecisionType;
 @Column('text', { nullable: true }) reason!: string | null;
 @Column('jsonb') requestedFields!: RequestableItem[];
 @Column('varchar') previousStatus!: ApplicationStatus;
 @Column('varchar') newStatus!: ApplicationStatus;
 @Column('integer') applicationVersion!: number;
 @Column('jsonb', { nullable: true }) employment!: EmploymentAssignments | null;
 @Column('jsonb', { nullable: true }) previousEmployment!: Partial<EmploymentAssignments> | null;
 @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
}
// Submission data belongs in a restricted revision table, never in event/audit payloads.
@Entity('application_submissions')
export class ApplicationSubmission {
 @PrimaryGeneratedColumn('uuid') id!: string;
 @Column('uuid') applicationId!: string;
 @Column('integer') version!: number;
 @Column('jsonb') fields!: ApplicationFields;
 @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
}

// A change of responsible manager: who had it, who has it now, who changed it and the optional note for the history.
// HANDED_OVER is the move made when the previous manager's account was deactivated or their role changed.
@Entity('application_manager_changes')
export class ApplicationManagerChange {
 @PrimaryGeneratedColumn('uuid') id!: string;
 @Column('uuid') applicationId!: string;
 @Column('uuid') fromUserId!: string;
 @Column('uuid') toUserId!: string;
 @Column('uuid') actorId!: string;
 @Column('varchar') reason!: 'CHANGED' | 'HANDED_OVER';
 @Column('text', { nullable: true }) note!: string | null;
 @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
}
