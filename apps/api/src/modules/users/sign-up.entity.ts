import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { Role } from './user.entity';
export enum SignUpEnd { APPROVED = 'APPROVED', DECLINED = 'DECLINED', CANCELLED = 'CANCELLED', EXPIRED = 'EXPIRED' }
/** A sign-up link for one new staff member, and what they typed until it is decided (section 104). Only hashes of the link, the password and the code. */
@Entity('staff_sign_ups')
export class StaffSignUp {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ length: 64, unique: true, select: false }) tokenHash!: string;
  @Column({ type: 'enum', enum: Role, enumName: 'user_role' }) role!: Role;
  @Column({ type: 'varchar', length: 200, nullable: true }) note!: string | null;
  @Column('uuid') createdBy!: string;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
  @Column({ type: 'timestamptz' }) expiresAt!: Date;
  @Column({ type: 'timestamptz', nullable: true }) usedAt!: Date | null;
  @Column({ type: 'varchar', length: 100, nullable: true }) firstName!: string | null;
  @Column({ type: 'varchar', length: 100, nullable: true }) lastName!: string | null;
  @Column({ type: 'varchar', length: 254, nullable: true }) email!: string | null;
  @Column({ type: 'text', nullable: true, select: false }) passwordHash!: string | null;
  @Column({ type: 'text', nullable: true, select: false }) codeHash!: string | null;
  @Column({ type: 'integer', default: 0 }) wrongCodes!: number;
  @Column({ type: 'varchar', length: 20, nullable: true }) ended!: SignUpEnd | null;
  @Column({ type: 'timestamptz', nullable: true }) endedAt!: Date | null;
  @Column({ type: 'uuid', nullable: true }) endedBy!: string | null;
}
