/**
 * One rule for what an outside system (Google, RingCentral) says under a checklist step: MATCHES when it is what the step asks
 * for; DIFFERS only when IT marked the step Completed and the system says otherwise; INFO for everything else: nothing to
 * expect, a step not completed yet, or a finished, cancelled or reversed checklist (history). It never changes the step.
 */
export type StepVerdict = 'MATCHES' | 'DIFFERS' | 'INFO';
export function stepVerdict<State extends string>({ actual, expected, status, open }: { actual: State; expected: State | null; status: string | undefined; open: boolean }): StepVerdict {
  if (expected === null || !open) return 'INFO';
  return actual === expected ? 'MATCHES' : status === 'COMPLETED' ? 'DIFFERS' : 'INFO';
}
