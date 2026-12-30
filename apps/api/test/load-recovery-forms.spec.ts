import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AskedDriverDto, BrokerDto, CarrierDto, ChangeDriverDto, ContinueDto, CostDto, DeliveredDto, DriverAmountsDto, GiveLoadDto, NewLoadRecoveryDto, NotDeliveredDto, PriceMilesDto, ReportLoadDto, StoppedAgainDto, StoppedDto, ToldDto } from '../src/modules/load-recovery/load-recovery.dto';

// The same table as the web's types.test.ts: what the page lets through, the API takes, and what it stops, the API refuses.
const DTOS = { new: [NewLoadRecoveryDto, {}], report: [ReportLoadDto, {}], priceMiles: [PriceMilesDto, { version: 1 }], asked: [AskedDriverDto, { version: 1 }], agreed: [GiveLoadDto, { version: 1, take: 'OWN' }],
 change: [ChangeDriverDto, { version: 1, truckType: 'SEMI' }], delivered: [DeliveredDto, { version: 1 }], notDelivered: [NotDeliveredDto, { version: 1 }],
 stopped: [StoppedDto, { version: 1 }], stoppedAgain: [StoppedAgainDto, { version: 1 }], continues: [ContinueDto, { version: 1, truckType: 'SEMI' }], carrier: [CarrierDto, { version: 1 }],
 broker: [BrokerDto, { version: 1 }], cost: [CostDto, {}], driverAmounts: [DriverAmountsDto, { id: '11111111-1111-4111-8111-111111111111' }],
 told: [ToldDto, { approvalId: '11111111-1111-4111-8111-111111111111', driverId: '11111111-1111-4111-8111-111111111111', toldVersion: 0 }] } as const;
type Form = { good: Record<string, string>; fields: Record<string, { takes: string[]; refuses: string[] }> };
const { forms } = JSON.parse(readFileSync(join(__dirname, '../../../docs/load-recovery/form-values.json'), 'utf8')) as { forms: Record<string, Form> };

describe('Load recovery form values', () => {
 for (const [name, [dto, always]] of Object.entries(DTOS)) for (const [field, { takes, refuses }] of Object.entries(forms[name].fields)) {
  // Empty text is sent as null, and the broker's times as whole moments, as the pages send them.
  const sent = (typed: Record<string, string>) => Object.fromEntries(Object.entries(typed).map(([key, value]) => [key, ['answeredAt', 'toldAt'].includes(key) && value ? `${value}:00.000Z` : value || null]));
  const wrong = (value: string) => validateSync(plainToInstance(dto as new () => object, { ...always, ...sent({ ...forms[name].good, [field]: value }), ...(name === 'carrier' ? { notOurs: true } : {}) })).map(error => error.property);
  it(`${name}: ${field}`, () => {
   for (const value of takes) expect([value, wrong(value)]).toEqual([value, []]);
   for (const value of refuses) expect([value, wrong(value)]).toEqual([value, [field]]);
  });
 }
});
