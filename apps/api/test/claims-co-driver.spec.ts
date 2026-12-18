import { Marks, maskPlates, preparedFields, putBackMarks } from '../src/modules/insurance/claims-co-driver';
import { readClaimsCoDriverAnswer } from '../src/modules/updates/claude';

// Section 80 slice 1: the claims masking pass, the numbered marks and what may be filled in. Every name here is fictional.
describe('claims Co-driver masking', () => {
  // As Marks does, a held value waits behind a private-use character, so a later rule can't match inside it.
  const plate = (text: string) => {
    const held: string[] = [];
    return maskPlates(text, (_kind, value) => { held.push(value); return ''; }).replace(//g, () => `<${held.shift()}>`);
  };
  it('masks licence plates written after a plate word or a state code, and leaves other words alone', () => {
    expect(plate('plate TX 7KR 221, trailer tag ABC 123')).toBe('plate <TX 7KR 221>, trailer tag <ABC 123>');
    expect(plate('госномер А123ВС')).toBe('госномер <А123ВС>');
    expect(plate('Hit a car with plate: 4GHT 88 near the dock')).toBe('Hit a car with plate: <4GHT 88> near the dock');
    expect(plate('A car from TX 7KR 221 hit us')).toBe('A car from TX <7KR 221> hit us');
    // Not a plate: no digit, too short, or a state word in a sentence.
    expect(plate('the tag was torn, no plate on it')).toBe('the tag was torn, no plate on it');
    expect(plate('IN 2 hours, OK 30 min')).toBe('IN 2 hours, OK 30 min');
    // The bare word номер: letters and digits together are a plate; digits alone (a load or phone number) are left to maskText.
    expect(plate('номер AB 12, номер груза 447655')).toBe('номер <AB 12>, номер груза 447655');
  });
  it('numbers each value once across every part of a question, and puts the marks back', () => {
    const marks = new Marks(['Aidar', 'Saliev'], ['Truck 412 · Aidar Saliev'], ['Aidar Saliev']);
    const first = marks.mask('Aidar Saliev: груз 447655, звони 555-0142, mail aidar@example.test, plate TX 7KR 221');
    expect(first).toBe('[name 1]: груз [number 1], звони [number 2], mail [email 1], plate [code 1]');
    // The same value later gets the same mark, in any case; a VIN is a code already.
    expect(marks.mask('load 447655 for aidar saliev, VIN 1FUJGLDR5CLBP8834')).toBe('load [number 1] for [name 1], VIN [code 2]');
    // The workspace's own report and claim numbers stay as written (found on staging, Dec 17): they name no one.
    expect(marks.mask('Fill in the form from R-0011 for C-0010, load 447655')).toBe('Fill in the form from R-0011 for C-0010, load [number 1]');
    expect(putBackMarks('Load [number 1] for [name 1]; [name 9] stays', marks.map)).toBe('Load 447655 for Aidar Saliev; [name 9] stays');
  });
  it('fills only the fixed list, drops a field with a mark it didn’t make, and takes the load number only as one whole mark with its source', () => {
    const marks = new Marks([], [], []);
    marks.mask('Груз 447655 в порядке, call 555-0142');
    const at = new Date('2026-12-16T12:05:00Z');
    const fields = preparedFields({ kind: 'OWN_EQUIPMENT', location: 'Love’s fuel stop, Amarillo TX', description: 'Backed into a pole; [name 3] saw it.', loadNumber: '[number 1]', brokerContact: '[email 4]' },
      marks.map, [{ text: 'Груз 447655 в порядке, call 555-0142', at }]);
    expect(fields).toEqual([{ field: 'kind', value: 'OWN_EQUIPMENT' }, { field: 'location', value: 'Love’s fuel stop, Amarillo TX' },
      { field: 'loadNumber', value: '447655', from: 'From “Груз 447655 в порядке, call 555-0142”, Dec 16, 7:05 AM' }]);
    // The source is the message holding the whole number, never one where it is part of a longer one.
    const later = new Marks([], [], []);
    later.mask('груз 4476');
    expect(preparedFields({ loadNumber: '[number 1]' }, later.map, [{ text: 'invoice 44761234', at }, { text: 'груз 4476', at }])[0].from).toMatch(/^From “груз 4476”/);
    // A load number that isn't one whole mark, or a mark that wasn't sent, is left empty.
    expect(preparedFields({ loadNumber: 'load [number 1]' }, marks.map, [])).toEqual([]);
    expect(preparedFields({ loadNumber: '[number 7]' }, marks.map, [])).toEqual([]);
  });
  it('reads Claude’s answer field by field and keeps nothing outside the list', () => {
    const answer = readClaimsCoDriverAnswer(JSON.stringify({ answer: 'Our truck.', steps: ['Ask for photos.', 7], fill: { kind: 'FINE', location: ' Amarillo ', description: '', loadNumber: '[number 1]', brokerContact: '', amountClaimed: '20000', status: 'CLOSED' } }));
    expect(answer).toEqual({ answer: 'Our truck.', steps: ['Ask for photos.'], fill: { location: 'Amarillo', loadNumber: '[number 1]' } });
    expect(readClaimsCoDriverAnswer('{"answer":"","steps":[],"fill":{}}')).toBeNull();
    expect(readClaimsCoDriverAnswer('not json')).toBeNull();
  });
});
