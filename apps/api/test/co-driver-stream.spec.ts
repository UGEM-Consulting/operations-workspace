import { closePartialJson, partialCoDriverAnswer } from '../src/modules/updates/claude';

// Section 81 slice 1: while Claude writes, only complete causes and steps show, never half a sentence.
describe('Co-driver streaming: the complete parts of an answer being written', () => {
  const whole = JSON.stringify({ answer: 'Likely a lock.', causes: [{ text: 'Locked after tries', sure: 'MOST_LIKELY' }, { text: 'Old password', sure: 'POSSIBLE' }],
    steps: ['Unlock it', 'Sign in with Google'], look: ['RingCentral Admin'], similar: ['A'] });

  it('shows nothing until a first value is complete', () => {
    expect(closePartialJson('')).toBeNull();
    expect(closePartialJson('{"answer":"Likely a lo')).toBeNull();
    expect(partialCoDriverAnswer('{"answer":"Likely a lo')).toBeNull();
  });

  it('cuts back to the last complete value and closes what is open', () => {
    expect(closePartialJson('{"answer":"Likely a lock.","causes":[{"text":"Locked after tries","sure":"MOST')).toEqual({ answer: 'Likely a lock.', causes: [{ text: 'Locked after tries' }] });
    expect(closePartialJson('{"a":"x, \\"y\\"","b":[1,2')).toEqual({ a: 'x, "y"', b: [1] });
  });

  it('keeps a cause only with its text and how sure, and a step only once the next comma or bracket came', () => {
    const at = (end: string) => partialCoDriverAnswer(whole.slice(0, whole.indexOf(end) + end.length));
    expect(at('"Locked after tries"')).toEqual({ answer: 'Likely a lock.', causes: [], steps: [], look: [], similar: [] });
    expect(at('"MOST_LIKELY"}')).toMatchObject({ causes: [{ text: 'Locked after tries', sure: 'MOST_LIKELY' }], steps: [] });
    expect(at('"Unlock it"')).toMatchObject({ steps: [] });
    expect(at('"Unlock it",')).toMatchObject({ steps: ['Unlock it'] });
    expect(at('"Sign in with Google"]')).toMatchObject({ steps: ['Unlock it', 'Sign in with Google'], look: [] });
    // The whole answer reads as every part; the similar letters come only with the finished answer.
    expect(partialCoDriverAnswer(whole)).toMatchObject({ causes: [{}, {}], steps: ['Unlock it', 'Sign in with Google'], look: ['RingCentral Admin'], similar: [] });
  });

  it('reads every prefix of a long answer without throwing, never showing a step that later changes', () => {
    let last: string[] = [];
    for (let i = 0; i <= whole.length; i++) {
      const steps = partialCoDriverAnswer(whole.slice(0, i))?.steps ?? [];
      expect(steps.slice(0, last.length)).toEqual(last);
      last = steps;
    }
  });
});
