import { z } from "zod";
import { MAX_MOCK_SETS, type MockSnapshot } from "./mock-checkout";

const equipment = z.object({
  manufacturer: z.string(), model: z.string(), revisionId: z.string(), id: z.string(),
});
const line = z.object({ quantity: z.number().int().min(1).max(MAX_MOCK_SETS) });
export const cartSchema = z.array(z.discriminatedUnion("kind", [
  line.extend({
    kind: z.literal("set"), label: z.string(), modulesPerSet: z.number().int().positive(),
    designPowerWp: z.number().positive(), inverter: equipment, pvModule: equipment,
    topology: z.array(z.object({ trackerIndex: z.number(), seriesModules: z.array(z.number()) })),
    basis: z.string(), hasOverrides: z.boolean(),
  }),
  line.extend({
    kind: z.enum(["inverter", "pv_module"]), id: z.string(), name: z.string(),
    spec: z.string(), demo: z.boolean(),
  }),
]));
export function restoreCart(data: unknown) {
  if (!Array.isArray(data)) return [];
  return data.flatMap((row) => {
    const parsed = cartSchema.element.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

export type CartLine = z.infer<typeof cartSchema>[number];
export type ProductLine = Exclude<CartLine, { kind: "set" }>;

export function setLine(snapshot: MockSnapshot): CartLine {
  const { equipment, assumptions, overrides, engineVersion } = snapshot.calculation;
  return {
    kind: "set", quantity: 1, label: snapshot.label, ...equipment, topology: snapshot.topology,
    modulesPerSet: snapshot.modulesPerSet, designPowerWp: snapshot.designPowerWp,
    basis: JSON.stringify([snapshot.kind, engineVersion, assumptions, overrides]),
    hasOverrides: overrides !== null,
  };
}

export function lineKey(item: CartLine) {
  return item.kind === "set"
    ? JSON.stringify([
        item.inverter.id, item.inverter.revisionId, item.pvModule.id, item.pvModule.revisionId,
        item.topology.map(({ trackerIndex, seriesModules }) => [trackerIndex, seriesModules]),
        item.basis, item.designPowerWp,
      ])
    : JSON.stringify([item.kind, item.id]);
}

export function addLine(items: CartLine[], item: CartLine) {
  const key = lineKey(item);
  const existing = items.find((entry) => lineKey(entry) === key);
  if (!existing) return [...items, item];
  const quantity = existing.quantity + item.quantity;
  if (quantity > MAX_MOCK_SETS) return null;
  return items.map((entry) => entry === existing ? { ...entry, quantity } : entry);
}

export function cartTotals(items: CartLine[]) {
  const totals = { inverter: 0, pv_module: 0, set: 0 };
  for (const item of items) {
    totals[item.kind] += item.quantity;
    if (item.kind === "set") {
      totals.inverter += item.quantity;
      totals.pv_module += item.quantity * item.modulesPerSet;
    }
  }
  return totals;
}
