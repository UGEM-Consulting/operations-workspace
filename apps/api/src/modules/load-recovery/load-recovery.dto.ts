import { applyDecorators } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateBy, ValidateIf } from 'class-validator';
import { INTERNATIONAL_PHONE_PATTERN } from '../onboarding/application-requirements';
import { filled, oneLine, text, upper } from '../safety/dto-helpers';
import { NoSsn } from '../safety/pii';
import { US_STATES } from '../safety/safety.entity';

export const PROBLEMS = ['TRUCK', 'ACCIDENT', 'DRIVER', 'POLICE', 'OTHER'] as const;
export const PROBLEM_REASONS = ['HEALTH', 'HOURS', 'UNSAFE', 'DOCUMENT', 'QUIT', 'OTHER'] as const;
export const TRUCK_TYPES = ['SEMI', 'PICKUP'] as const;
export const LIST_TABS = ['OPEN', 'FINISHED', 'NOT_NEEDED', 'ALL'] as const;

const CITY = /^\p{L}[\p{L} .'-]{0,39}$/u, ZIP = /^\d{5}$/;
/** A city and state, or a ZIP: the only place kept outside Exact place, since later slices send it to Telegram and the map service. */
export function isPlace(value: unknown): boolean {
 if (typeof value !== 'string') return false;
 if (ZIP.test(value)) return true;
 const [city, state, ...rest] = value.split(', ');
 return !rest.length && CITY.test(city) && (US_STATES as readonly string[]).includes(state ?? '');
}
/** "lincoln ,ne" → "Lincoln, NE", with a straight apostrophe, so one place is written one way. A city with a capital keeps its own (McAllen). */
const tidyPlace = (value: unknown) => {
 if (typeof value !== 'string') return value;
 const place = value.trim().replace(/\s+/g, ' ').replace(/[’‘]/g, "'").replace(/ ?, ?([A-Za-z]{2})$/, (_whole, state: string) => `, ${state.toUpperCase()}`);
 const city = place.split(', ')[0];
 return city === city.toLowerCase() ? place.replace(/(^|[ -])\p{Ll}(?=.*,)/gu, start => start.toUpperCase()) : place;
};
const Place = () => applyDecorators(Transform(({ value }: { value: unknown }) => tidyPlace(value)),
 ValidateBy({ name: 'place', validator: { validate: isPlace, defaultMessage: () => 'Type a city and state, or a ZIP. Like Lincoln, NE. Leave out streets and names of places.' } }));
/** "#112" and "Truck 112" are 112: the number is compared to find a driver who is busy on another recovery. */
const bareNumber = (word: string) => Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().replace(new RegExp(`^(?:${word}\\b)?\\s*#?\\s*`, 'i'), '') : value);
const UNIT_NUMBER = /^(?=.*[A-Za-z0-9])[A-Za-z0-9-]{1,10}$/;
/** First and last name: two to five words of letters, so a phone or a sentence can't stand where a name is compared and masked. */
const NAME = /^\p{L}[\p{L}'’.-]*(?: \p{L}[\p{L}'’.-]*){1,4}$/u;
const isLocalTime = (value: unknown) => {
 if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(value)) return false;
 const time = new Date(`${value}:00Z`);
 return !Number.isNaN(time.getTime()) && time.toISOString().slice(0, 16) === value;
};

/** Money as typed in dollars ("$5,000.00", "4.28"), kept in cents. Only typed text: a bare number would be cents to one side and dollars to the other. */
const MONEY = /^\$?\s?(\d{1,3}(?:,\d{3})+|\d{1,7})(?:\.(\d{1,2}))?$/, MILES = /^(\d{1,3}(?:,\d{3})+|\d{1,4})$/;
const typedNumber = (read: (value: string) => number) => Transform(({ value }: { value: unknown }) => value === null || value === undefined ? value : typeof value !== 'string' ? NaN : value.trim() ? read(value.trim()) : null);
export const cents = (value: string) => { const [, whole, part = ''] = value.match(MONEY) ?? []; return whole ? Number(whole.replace(/,/g, '')) * 100 + Number(part.padEnd(2, '0')) : NaN; };
const Money = (message: string, min = 1) => applyDecorators(typedNumber(cents), IsInt({ message }), Min(min, { message }), Max(100_000_000, { message: 'Type an amount up to $1,000,000.' }));
const Miles = (message: string, min = 0) => applyDecorators(typedNumber(value => MILES.test(value) ? Number(value.replace(/,/g, '')) : NaN), IsInt({ message }), Min(min, { message }), Max(9999, { message: 'Type up to 9,999 miles.' }));
const Maybe = () => applyDecorators(IsOptional(), ValidateIf(filled));
const PRICE = 'Type the price in dollars, like 5000 or 4,870.50.', WHOLE = 'Type the whole trip in whole miles, like 1000.';
const DriverName = () => applyDecorators(oneLine(), IsString(), MaxLength(120), Matches(NAME, { message: 'Type the driver’s first and last name.' }));
const TruckNumber = () => applyDecorators(bareNumber('truck'), IsString(), Matches(UNIT_NUMBER, { message: 'Type the truck number: up to 10 letters, digits and hyphens.' }));
const Phone = () => applyDecorators(text(), IsString(), MaxLength(40), Matches(INTERNATIONAL_PHONE_PATTERN, { message: 'Enter a phone number with 7 to 15 digits.' }));
const LocalTime = (message: string) => ValidateBy({ name: 'localTime', validator: { validate: isLocalTime, defaultMessage: () => message } });

/** What Edit details changes: everything typed about the load and its first driver, except the three places. */
export class LoadRecoveryDetailsDto {
 @DriverName() driverName!: string;
 @TruckNumber() truckNumber!: string;
 @IsIn(TRUCK_TYPES, { message: 'Choose the truck type.' }) truckType!: (typeof TRUCK_TYPES)[number];
 @bareNumber('trailer') @IsOptional() @ValidateIf(filled) @IsString() @Matches(UNIT_NUMBER, { message: 'A trailer number has up to 10 letters, digits and hyphens.' }) trailerNumber?: string | null;
 @Maybe() @Phone() phone?: string | null;
 @IsUUID(undefined, { message: 'Choose the MC.' }) mcId!: string;
 @IsOptional() @ValidateIf(filled) @IsUUID() dispatcherId?: string | null;
 @IsIn(PROBLEMS, { message: 'Choose what happened.' }) problem!: (typeof PROBLEMS)[number];
 @ValidateIf((dto: LoadRecoveryDetailsDto) => dto.problem === 'DRIVER') @IsIn(PROBLEM_REASONS, { message: 'Choose why the driver can’t continue.' }) problemReason?: (typeof PROBLEM_REASONS)[number] | null;
 @text() @IsOptional() @IsString() @MaxLength(1000) @NoSsn() note?: string | null;
 @oneLine() @IsOptional() @IsString() @MaxLength(160) @NoSsn() exactPlace?: string | null;
 @oneLine() @IsOptional() @IsString() @MaxLength(160) @NoSsn() broker?: string | null;
 // The receiver's local time as the rate confirmation gives it: no time zone, kept and shown as typed.
 @Maybe() @LocalTime('Enter the day and time the delivery is due.') deliveryDue?: string | null;
 // Until claims are linked (its own section), an accident's claim is named by its number.
 @upper() @IsOptional() @ValidateIf(filled) @Matches(/^C-\d{4,8}$/, { message: 'A claim number looks like C-0013.' }) claimNumber?: string | null;
}
// The load number is on each form apart: a rule inherited as optional can't be made required again.
export class UpdateLoadRecoveryDto extends LoadRecoveryDetailsDto {
 @oneLine() @IsOptional() @IsString() @MaxLength(60) @NoSsn() loadNumber?: string | null;
 @IsInt() @Min(1) version!: number;
}
/** New load recovery: the report's form, started at once by who will run it, so the load number is asked. */
export class NewLoadRecoveryDto extends LoadRecoveryDetailsDto {
 @oneLine() @IsString() @IsNotEmpty({ message: 'Type the load number.' }) @MaxLength(60) @NoSsn() loadNumber!: string;
 @Place() stoppedAt!: string;
 @IsOptional() @ValidateIf(filled) @Place() origin?: string | null;
 @IsOptional() @ValidateIf(filled) @Place() deliversTo?: string | null;
 @Maybe() @Money(PRICE) price?: number | null;
 @Maybe() @Miles(WHOLE, 1) wholeMiles?: number | null;
}
export class LoadRecoveryVersionDto { @IsInt() @Min(1) version!: number; }
/** Price and miles: the three places are changed only here. Each may still be empty while a driver is being found. */
export class PriceMilesDto extends LoadRecoveryVersionDto {
 @Maybe() @Money(PRICE) price?: number | null;
 @Maybe() @Miles(WHOLE, 1) wholeMiles?: number | null;
 @Maybe() @Miles('Type the miles driven in whole miles, like 500.') milesDriven?: number | null;
 @Place() stoppedAt!: string;
 /** Where the driver who stopped last stopped, once someone stopped after the first driver. */
 @IsOptional() @Place() lastStoppedAt?: string;
 @Maybe() @Place() origin?: string | null;
 @Maybe() @Place() deliversTo?: string | null;
}
const PAY = 'Type the pay in dollars, like 3000 or 2,850.50.', EMPTY_MILES = 'Type the empty miles in whole miles, like 80.', EMPTY_RATE = 'Type what an empty mile pays in dollars, like 5 or 4.28.';
/** Every field may be missing: what isn't typed yet reads as saved, or isn't worked out. */
export class CalculateDto {
 @IsOptional() @Money(PRICE) price?: number | null;
 @IsOptional() @Miles(WHOLE, 1) wholeMiles?: number | null;
 @IsOptional() @Miles('Type the miles driven in whole miles, like 500.') milesDriven?: number | null;
 @IsOptional() @Money(PAY, 0) pay?: number | null;
 @IsOptional() @Miles(EMPTY_MILES) emptyMiles?: number | null;
 @IsOptional() @Money(EMPTY_RATE, 0) emptyRate?: number | null;
 @IsOptional() @Miles('Type whole miles, like 200.') miles?: number | null;
}
export const ANSWERS = ['WAITING', 'YES', 'NO'] as const;
/** A driver the manager called, added after the call, so the phone is asked. */
export class AskedDriverDto extends LoadRecoveryVersionDto {
 @DriverName() driverName!: string;
 @TruckNumber() truckNumber!: string;
 @IsIn(TRUCK_TYPES, { message: 'Choose the truck type.' }) truckType!: (typeof TRUCK_TYPES)[number];
 @IsUUID(undefined, { message: 'Choose the MC.' }) mcId!: string;
 @Phone() phone!: string;
 @Maybe() @Place() place?: string | null;
 @Maybe() @Miles(EMPTY_MILES) emptyMiles?: number | null;
 @IsIn(ANSWERS, { message: 'Choose their answer.' }) answer!: (typeof ANSWERS)[number];
 @Maybe() @Money(PAY) pay?: number | null;
}
/** Who in Safety was asked, and the ticks. The service says which ticks are needed and what to do about a missing one. */
export class SafetyCheckDto extends LoadRecoveryVersionDto {
 @Maybe() @IsUUID(undefined, { message: 'Choose who in Safety you asked.' }) safetyUserId?: string | null;
 @IsOptional() @IsBoolean() safetyOk?: boolean;
 @IsOptional() @IsBoolean() hoursOk?: boolean;
 @IsOptional() @IsBoolean() brokerOk?: boolean;
 /** The recovery manager says the truck is a truck owner's, so the owner must agree. */
 @IsOptional() @IsBoolean() ownersTruck?: boolean;
 @IsOptional() @IsBoolean() ownerOk?: boolean;
}
class AgreedDto extends SafetyCheckDto {
 @Money(PAY) pay!: number;
 @LocalTime('Type the day and time the driver is expected at the receiver.') expectedAt!: string;
 @Maybe() @Miles(EMPTY_MILES) emptyMiles?: number | null;
 // Asked only with empty miles; zero is a choice, so it is typed.
 @ValidateIf((dto: AgreedDto) => !!dto.emptyMiles) @Money(EMPTY_RATE, 0) emptyRate?: number | null;
}
export class GiveLoadDto extends AgreedDto { @IsIn(['OWN', 'STOPPED'], { message: 'Choose how the driver takes the load.' }) take!: 'OWN' | 'STOPPED'; }
export class ChangeDriverDto extends AgreedDto {
 @Phone() phone!: string;
 @TruckNumber() truckNumber!: string;
 @IsIn(TRUCK_TYPES, { message: 'Choose the truck type.' }) truckType!: (typeof TRUCK_TYPES)[number];
}
/** What a stop asks, whoever stopped: what happened, where, and the miles. */
export class StopDto extends LoadRecoveryVersionDto {
 @IsIn(PROBLEMS, { message: 'Choose what happened.' }) problem!: (typeof PROBLEMS)[number];
 @ValidateIf((dto: StopDto) => dto.problem === 'DRIVER') @IsIn(PROBLEM_REASONS, { message: 'Choose why the driver can’t continue.' }) problemReason?: (typeof PROBLEM_REASONS)[number] | null;
 @Place() stoppedAt!: string;
 @Miles('Type whole miles, like 200.') miles!: number;
}
/** A recovery driver or carrier who stopped too: their pay for those miles as well. */
export class StoppedDto extends StopDto { @Money(PAY, 0) pay!: number; }
/** The first driver, in all: their pay is by miles. */
export class StoppedAgainDto extends StopDto {}
/** Why a driver or carrier didn't go. */
export class DidNotGoDto extends LoadRecoveryVersionDto { @text() @IsString() @IsNotEmpty({ message: 'Say why.' }) @MaxLength(300) @NoSsn() reason!: string; }
export class PutBackDto extends LoadRecoveryVersionDto { @text() @IsString() @IsNotEmpty({ message: 'Say why.' }) @MaxLength(300) @NoSsn() reason!: string; }
export class ContinueDto extends SafetyCheckDto {
 @LocalTime('Type the day and time the driver is expected at the receiver.') expectedAt!: string;
 @TruckNumber() truckNumber!: string;
 @IsIn(TRUCK_TYPES, { message: 'Choose the truck type.' }) truckType!: (typeof TRUCK_TYPES)[number];
}
/** A carrier the broker found and pays. */
export class CarrierDto extends LoadRecoveryVersionDto {
 @oneLine() @IsString() @IsNotEmpty({ message: 'Type the carrier’s name.' }) @MaxLength(120) @NoSsn() carrier!: string;
 @Money('Type the carrier’s price in dollars, like 1600.') price!: number;
 @Maybe() @Phone() phone?: string | null;
 @LocalTime('Type the day and time the carrier is expected at the receiver.') expectedAt!: string;
 @IsOptional() @IsBoolean() notOurs?: boolean;
}
export class DeliveredDto extends LoadRecoveryVersionDto { @LocalTime('Type the day and time it was delivered.') deliveredAt!: string; }
export class NotDeliveredDto extends LoadRecoveryVersionDto {
 @text() @IsString() @IsNotEmpty({ message: 'Say what happened to the load.' }) @MaxLength(300) @NoSsn() reason!: string;
 @Maybe() @Miles('Type whole miles, like 200.') miles?: number | null;
 @Maybe() @Money(PAY, 0) pay?: number | null;
}
export class NotNeededDto extends LoadRecoveryVersionDto { @text() @IsString() @IsNotEmpty({ message: 'Say why.' }) @MaxLength(300) @NoSsn() reason!: string; }
export class LoadRecoveryNoteDto {
 @text() @IsString() @IsNotEmpty({ message: 'Write the note.' }) @MaxLength(1000) @NoSsn() note!: string;
 /** Dispatch, team leads and Safety see it too (their pages come in slice 4). */
 @IsOptional() @IsBoolean() shared?: boolean;
}
/** Removes a note, or a reason in the history, for good. With no event it is the Note under What happened. */
export class ClearNoteDto {
 @IsOptional() @IsUUID() eventId?: string;
 @text() @IsString() @IsNotEmpty({ message: 'Say why.' }) @MaxLength(300) @NoSsn() reason!: string;
}
/** What the form has so far, to warn about a load already reported or a driver already on another recovery. */
export class LoadRecoveryCheckDto {
 @oneLine() @IsOptional() @IsString() @MaxLength(120) driverName?: string;
 @bareNumber('truck') @IsOptional() @IsString() @MaxLength(40) truckNumber?: string;
 @text() @IsOptional() @IsString() @MaxLength(40) phone?: string;
 @oneLine() @IsOptional() @IsString() @MaxLength(60) loadNumber?: string;
 @IsOptional() @ValidateIf(filled) @IsUUID() mcId?: string;
 @IsOptional() @IsUUID() excludeId?: string;
}
export class LoadRecoveryListQuery {
 @IsOptional() @IsIn(LIST_TABS) status?: (typeof LIST_TABS)[number];
 @IsOptional() @IsString() @MaxLength(100) search?: string;
 @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000) page?: number;
}
