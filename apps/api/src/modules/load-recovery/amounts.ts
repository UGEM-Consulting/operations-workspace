// The amounts of a load recovery (section 98), in whole cents, in one place. The pages never multiply: they ask for these.
// Rounding is half up to the cent, a price per mile is rounded before it is multiplied, and the last part takes what is left.

/** a × b ÷ c, half up. Prices stay under $10 million and miles under 10,000, far inside what a number holds exactly. */
const share = (a: number, b: number, c: number) => Math.floor((2 * a * b + c) / (2 * c));

/** The price and miles of a load, once all three are typed. */
export interface PriceMiles { priceCents: number; wholeMiles: number; milesDriven: number }
export const priceMilesOf = (row: { [K in keyof PriceMiles]: number | null }): PriceMiles | null =>
 row.priceCents && row.wholeMiles && row.milesDriven !== null && row.milesDriven < row.wholeMiles ? { priceCents: row.priceCents, wholeMiles: row.wholeMiles, milesDriven: row.milesDriven } : null;

/** What to offer: the miles left and their pay by miles. The driver of the last miles takes the rounding cent. */
export function offerOf({ priceCents, wholeMiles, milesDriven }: PriceMiles) {
 const drivenCents = share(priceCents, milesDriven, wholeMiles);
 return { milesLeft: wholeMiles - milesDriven, payCents: priceCents - drivenCents, perMileCents: share(priceCents, 1, wholeMiles) };
}
export type Offer = ReturnType<typeof offerOf>;
/** Agreed pay above pay by miles is extra pay; below it, a saving (less than zero). */
export const extraOf = (offer: Offer, agreedCents: number) => agreedCents - offer.payCents;
export const emptyPayOf = (miles: number, rateCents: number) => miles * rateCents;
/** A recovery driver who didn't drive all the miles left: that part of the agreed pay. */
export const partOf = (offer: Offer, agreedCents: number, miles: number) => share(agreedCents, miles, offer.milesLeft);
