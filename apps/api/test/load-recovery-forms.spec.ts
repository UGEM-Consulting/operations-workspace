import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AskedDriverDto, CarrierDto, ChangeDriverDto, ContinueDto, DeliveredDto, GiveLoadDto, NewLoadRecoveryDto, NotDeliveredDto, PriceMilesDto, StoppedAgainDto, StoppedDto } from '../src/modules/load-recovery/load-recovery.dto';

// The same table as the web's types.test.ts: what the page lets through, the API takes, and what it stops, the API refuses.
const DTOS = { new: [NewLoadRecoveryDto, {}], priceMiles: [PriceMilesDto, { version: 1 }], asked: [AskedDriverDto, { version: 1 }], agreed: [GiveLoadDto, { version: 1, take: 'OWN' }],
 change: [ChangeDriverDto, { version: 1, truckType: 'SEMI' }], delivered: [DeliveredDto, { version: 1 }], notDelivered: [NotDeliveredDto, { version: 1 }],
 stopped: [StoppedDto, { version: 1 }], stoppedAgain: [StoppedAgainDto, { version: 1 }], continues: [ContinueDto, { version: 1, truckType: 'SEMI' }], carrier: [CarrierDto, { version: 1 }] } as const;
type Form = { good: Record<string, string>; fields: Record<string, { takes: string[]; refuses: string[] }> };
const { forms } = JSON.parse(readFileSync(join(__dirname, '../../../docs/load-recovery/form-values.json'), 'utf8')) as { forms: Record<string, Form> };

describe('Load recovery form values', () => {
 for (const [name, [dto, always]] of Object.entries(DTOS)) for (const [field, { takes, refuses }] of Object.entries(forms[name].fields)) {
  // Empty text is sent as null, as the pages send it.
  const wrong = (value: string) => validateSync(plainToInstance(dto as new () => object, { ...always, ...forms[name].good, ...(name === 'carrier' ? { notOurs: true } : {}), [field]: value || null })).map(error => error.property);
  it(`${name}: ${field}`, () => {
   for (const value of takes) expect([value, wrong(value)]).toEqual([value, []]);
   for (const value of refuses) expect([value, wrong(value)]).toEqual([value, [field]]);
  });
 }
});
