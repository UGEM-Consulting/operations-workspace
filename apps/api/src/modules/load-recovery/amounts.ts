// The amounts of a load recovery (section 98), in whole cents, in one place. The pages never multiply: they ask for these.
// Rounding is half up to the cent, a price per mile is rounded before it is multiplied, and the last part takes what is left.

/** a × b ÷ c, half up. Prices stay under $10 million and miles under 10,000, far inside what a number holds exactly. */
export const share = (a: number, b: number, c: number) => Math.floor((2 * a * b + c) / (2 * c));

/** The price and miles of a load, once all three are typed: the first driver's miles, and those of each one who stopped after them. */
export interface PriceMiles { priceCents: number; wholeMiles: number; milesDriven: number; others: number[] }
const total = (miles: number[]) => miles.reduce((sum, one) => sum + one, 0);
/** The miles nobody has driven yet; null until the whole trip and everyone's miles are known. */
export const leftOf = (wholeMiles: number | null, driven: (number | null)[]) => wholeMiles === null || driven.includes(null) ? null : Math.max(0, wholeMiles - total(driven as number[]));
export const priceMilesOf = ({ priceCents, wholeMiles, milesDriven, others = [] }: { priceCents: number | null; wholeMiles: number | null; milesDriven: number | null; others?: number[] }): PriceMiles | null =>
 priceCents && wholeMiles && milesDriven !== null && milesDriven + total(others) < wholeMiles ? { priceCents, wholeMiles, milesDriven, others } : null;

/** What to offer: the miles left and their pay by miles. The driver of the last miles takes the rounding cent. */
export function offerOf({ priceCents, wholeMiles, milesDriven, others }: PriceMiles) {
 const driven = [milesDriven, ...others], drivenCents = total(driven.map(miles => share(priceCents, miles, wholeMiles)));
 return { milesLeft: leftOf(wholeMiles, driven)!, payCents: priceCents - drivenCents, perMileCents: share(priceCents, 1, wholeMiles) };
}
/** The first driver's pay by miles, for the miles they drove, also once every mile was driven. */
export const firstPayOf = ({ priceCents, wholeMiles, milesDriven }: { priceCents: number | null; wholeMiles: number | null; milesDriven: number | null }) =>
 priceCents && wholeMiles && milesDriven !== null && milesDriven <= wholeMiles ? share(priceCents, milesDriven, wholeMiles) : null;
export type Offer = ReturnType<typeof offerOf>;
/** Agreed pay above pay by miles is extra pay; below it, a saving (less than zero). */
export const extraOf = (offer: Offer, agreedCents: number) => agreedCents - offer.payCents;
export const emptyPayOf = (miles: number, rateCents: number) => miles * rateCents;
/** A recovery driver who didn't drive all the miles left: that part of the agreed pay. */
export const partOf = (offer: Offer, agreedCents: number, miles: number) => share(agreedCents, miles, offer.milesLeft);
