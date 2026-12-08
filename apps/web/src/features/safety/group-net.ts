/**
 * The net change a driver's open Telegram group changes ask for (section 59, SafetyGroupChangeNetScreen): per truck's group,
 * who to add and who to remove now. Changes are replayed oldest first; someone added and later removed cancels out, and a
 * driver who moved trucks and came back needs nothing. The workspace can't see the groups, so this is only what the
 * recorded changes say.
 */
export interface GroupChangeLike { id: string; reason: 'DISPATCHER_CHANGED' | 'TRUCK_CHANGED' | 'DRIVER_LEFT'; unit: string | null; newUnit: string | null; createdAt: string;
  doneAt: string | null; remove: string | null; add: string | null }
export interface GroupNet { unit: string | null; add: { name: string; who: 'driver' | 'dispatcher' }[]; remove: { name: string; who: 'driver' | 'dispatcher' }[] }

export function netGroupChanges(changes: GroupChangeLike[], driverName: string): { ids: string[]; groups: GroupNet[] } {
  const open = changes.filter(change => !change.doneAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  // unit (or '' when none recorded) → name → { count, who }
  const groups = new Map<string, Map<string, { count: number; who: 'driver' | 'dispatcher' }>>();
  const order: string[] = [];
  const bump = (unit: string | null, name: string | null, by: number, who: 'driver' | 'dispatcher') => {
    if (!name) return;
    const key = unit ?? '';
    if (!groups.has(key)) { groups.set(key, new Map()); order.push(key); }
    const people = groups.get(key)!, now = people.get(name) ?? { count: 0, who };
    people.set(name, { count: now.count + by, who });
  };
  for (const change of open) {
    if (change.reason === 'DISPATCHER_CHANGED') { bump(change.unit, change.remove, -1, 'dispatcher'); bump(change.unit, change.add, 1, 'dispatcher'); }
    else if (change.reason === 'TRUCK_CHANGED') { if (change.unit) bump(change.unit, driverName, -1, 'driver'); if (change.newUnit) bump(change.newUnit, driverName, 1, 'driver'); }
    else { bump(change.unit, change.remove, -1, 'dispatcher'); bump(change.unit, driverName, -1, 'driver'); }
  }
  return { ids: open.map(change => change.id), groups: order.map(key => {
    const people = [...groups.get(key)!.entries()];
    return { unit: key || null, add: people.filter(([, value]) => value.count > 0).map(([name, value]) => ({ name, who: value.who })),
      remove: people.filter(([, value]) => value.count < 0).map(([name, value]) => ({ name, who: value.who })) };
  }).filter(group => group.add.length || group.remove.length) };
}
