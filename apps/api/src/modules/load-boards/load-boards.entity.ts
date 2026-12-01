import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export const PROVIDERS = ['DAT', 'TRUCKSTOP'] as const;
export type Provider = typeof PROVIDERS[number];
export const PROVIDER_LABELS: Record<Provider, string> = { DAT: 'DAT', TRUCKSTOP: 'Truckstop' };
export type SeatStatus = 'ACTIVE' | 'SUSPENDED' | 'ENDED';
export type SeatEnd = 'ENDED' | 'MOVED' | 'LEFT';

/**
 * One of the company's DAT or Truckstop accounts (section 33), under one of our MCs (an archived one is fine) or another
 * company name. IT and administrators keep the list; archived, never deleted. "<provider> account not recorded" holds the
 * sign-ins recorded before the list, to be moved to their real account.
 */
@Entity('load_board_accounts')
export class LoadBoardAccount {
 @PrimaryGeneratedColumn('uuid') id!: string;
 @Column('varchar') provider!: Provider;
 @Column('varchar', { length: 100 }) name!: string;
 @Column('varchar', { length: 100 }) nameKey!: string;
 @Column('uuid', { nullable: true }) mcId!: string | null;
 @Column('varchar', { length: 100, nullable: true }) companyName!: string | null;
 @Column('boolean', { default: false }) placeholder!: boolean;
 @Column('timestamptz', { nullable: true }) archivedAt!: Date | null;
 @Column('integer', { default: 1 }) version!: number;
 @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
 @UpdateDateColumn({ type: 'timestamptz' }) updatedAt!: Date;
}

/**
 * Someone's access to a load board account: the sign-in email they use there (any email; never a password). Suspend keeps
 * it, Move ends it and opens one on another account, End closes it; ended seats stay as history. A sign-in may be shared.
 */
@Entity('member_load_board_seats')
export class LoadBoardSeat {
 @PrimaryGeneratedColumn('uuid') id!: string;
 @Column('uuid') memberId!: string;
 @Column('uuid') accountId!: string;
 @Column('varchar', { length: 254 }) signInEmail!: string;
 @Column('varchar', { default: 'ACTIVE' }) status!: SeatStatus;
 @Column('timestamptz') startedAt!: Date;
 @Column('timestamptz', { nullable: true }) suspendedAt!: Date | null;
 @Column('timestamptz', { nullable: true }) endedAt!: Date | null;
 @Column('varchar', { nullable: true }) endedHow!: SeatEnd | null;
 @Column('uuid', { nullable: true }) createdBy!: string | null;
 @Column('uuid', { nullable: true }) endedBy!: string | null;
 /** Suspended by IT for this leave (section 48), so the restore resumes only these. */
 @Column('uuid', { nullable: true }) suspendedByLeaveId!: string | null;
 @Column('integer', { default: 1 }) version!: number;
 @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
 @UpdateDateColumn({ type: 'timestamptz' }) updatedAt!: Date;
}

export type SeatRequestKind = 'ADD' | 'MOVE' | 'END';
export type SeatRequestSource = 'MANAGER' | 'LEAD' | 'MOVE' | 'REHIRE';
export type SeatRequestStatus = 'ASKED' | 'WAITING' | 'DONE' | 'DECLINED' | 'CANT' | 'CANCELLED';
/**
 * Section 48: a seat to add, move or end. A team lead's ask waits for a dispatch manager (ASKED); everything else waits for
 * IT (WAITING). IT records it done (the seat is added, moved or ended then) or that it can't be done, with a note.
 */
@Entity('load_board_seat_requests')
export class LoadBoardSeatRequest {
 @PrimaryGeneratedColumn('uuid') id!: string;
 @Column('uuid') memberId!: string;
 @Column('varchar') kind!: SeatRequestKind;
 @Column('uuid', { nullable: true }) accountId!: string | null;
 @Column('uuid', { nullable: true }) seatId!: string | null;
 @Column('varchar', { length: 254, nullable: true }) signInEmail!: string | null;
 @Column('varchar', { length: 500, nullable: true }) note!: string | null;
 @Column('varchar') source!: SeatRequestSource;
 @Column('varchar') status!: SeatRequestStatus;
 @Column('uuid') askedBy!: string;
 @Column('uuid', { nullable: true }) sentBy!: string | null;
 @Column('timestamptz', { nullable: true }) sentAt!: Date | null;
 @Column('varchar', { length: 500, nullable: true }) decisionNote!: string | null;
 @Column('uuid', { nullable: true }) doneBy!: string | null;
 @Column('timestamptz', { nullable: true }) doneAt!: Date | null;
 @Column('uuid', { nullable: true }) resultSeatId!: string | null;
 @Column('integer', { default: 1 }) version!: number;
 @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
 @UpdateDateColumn({ type: 'timestamptz' }) updatedAt!: Date;
}
