/**
 * The net change a driver's open Telegram group changes ask for (section 59, SafetyGroupChangeNetScreen): per truck's group,
 * who to add and who to remove now. The workspace can't see the groups, so this compares what the recorded changes say:
 * before the first open change, the driver and their dispatcher were in their truck's group (the group was last updated
 * then); replaying the changes oldest first, tracking the driver's truck and dispatcher, gives where they should be now
 * (nowhere once they left). Whatever differs is what to change: a dispatcher changed and changed back, or a truck left and
 * come back to, needs nothing, and a truck change brings the current dispatcher along to the new truck's group.
 */
export interface GroupChangeLike { id: string; reason: 'DISPATCHER_CHANGED' | 'TRUCK_CHANGED' | 'DRIVER_LEFT'; unit: string | null; newUnit: string | null; createdAt: string;
  doneAt: string | null; remove: string | null; add: string | null }
type Person = { name: string; who: 'driver' | 'dispatcher' };
export interface GroupNet { unit: string | null; add: Person[]; remove: Person[] }

export function netGroupChanges(changes: GroupChangeLike[], driverName: string): { ids: string[]; groups: GroupNet[] } {
  const open = changes.filter(change => !change.doneAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (!open.length) return { ids: [], groups: [] };
  // Where things stood when the group was last updated: the first change's truck, and the dispatcher the first dispatcher
  // change (or leaving) took away, since nobody changed them before it.
  const firstTruck = open[0].unit;
  const firstDispatcher = open.find(change => change.reason !== 'TRUCK_CHANGED')?.remove ?? null;
  let truck = firstTruck, dispatcher = firstDispatcher, left = false;
  for (const change of open) {
    if (change.reason === 'DRIVER_LEFT') { left = true; continue; }
    if (change.reason === 'DISPATCHER_CHANGED') dispatcher = change.add;
    if (change.newUnit) truck = change.newUnit;
  }
  const members = (unit: string | null, who: string | null): Map<string, Person[]> => {
    const people: Person[] = [{ name: driverName, who: 'driver' }, ...(who ? [{ name: who, who: 'dispatcher' as const }] : [])];
    return new Map([[unit ?? '', people]]);
  };
  const before = members(firstTruck, firstDispatcher), after = left ? new Map<string, Person[]>() : members(truck, dispatcher);
  const has = (map: Map<string, Person[]>, key: string, person: Person) => (map.get(key) ?? []).some(other => other.name === person.name);
  const keys = [...new Set([...before.keys(), ...after.keys()])];
  return { ids: open.map(change => change.id), groups: keys.map(key => ({
    unit: key || null,
    add: (after.get(key) ?? []).filter(person => !has(before, key, person)),
    remove: (before.get(key) ?? []).filter(person => !has(after, key, person)),
  })).filter(group => group.add.length || group.remove.length) };
}
