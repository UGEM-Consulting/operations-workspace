/** A load recovery's number as staff see it (LR-0014). */
export const loadRecoveryNumber = (n: number) => `LR-${String(n).padStart(4, '0')}`;
