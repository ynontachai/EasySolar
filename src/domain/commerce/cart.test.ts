import { describe, expect, it } from "vitest";
import { verifiedSizing } from "../../../tests/fixtures/verified-sizing";
import { addLine, cartSchema, cartTotals, restoreCart, setLine, type ProductLine } from "./cart";
import { createMockSnapshot } from "./mock-checkout";

const result = verifiedSizing();
const sets = result.candidates.map((candidate) =>
  setLine(createMockSnapshot(result, { kind: "recommended", candidateId: candidate.id })!),
);
const inverter: ProductLine = {
  kind: "inverter", name: "Extra inverter", id: result.equipment.inverter.id,
  quantity: 2, demo: true, spec: "10 kW",
};

describe("cart", () => {
  it("merges identical designs, preserving other layouts and individual equipment", () => {
    const items = addLine([sets[0], sets[1], inverter], sets[0])!;
    expect(items.map((item) => item.quantity)).toEqual([2, 1, 2]);
    expect(cartTotals(items)).toEqual({
      set: 3, inverter: 5,
      pv_module: result.candidates[0].totalModules * 2 + result.candidates[1].totalModules,
    });
    const restored = cartSchema.parse(JSON.parse(JSON.stringify(items)));
    expect(restored).toEqual(items);
    expect(addLine(restored, sets[0])?.map((item) => item.quantity)).toEqual([3, 1, 2]);
  });

  it("separates revisions, changed assumptions and custom layouts", () => {
    const changed = structuredClone(result);
    changed.equipment.inverter.revisionId += "-new";
    const selection = { kind: "recommended" as const, candidateId: result.candidates[0].id };
    const revision = setLine(createMockSnapshot(changed, selection)!);
    const custom = setLine(createMockSnapshot(result, {
      kind: "custom", layout: [{ trackerIndex: 1, seriesModules: [11] }, { trackerIndex: 2, seriesModules: [11] }],
    })!);
    const adjusted = structuredClone(result);
    adjusted.assumptions.tcellMinC = -5;
    const design = setLine(createMockSnapshot(adjusted, selection)!);
    expect(addLine([custom, design, revision], sets[0])).toHaveLength(4);
  });

  it("restores supported items even when a saved cart contains a retired item", () => {
    const saved = [sets[0], { ...inverter, kind: "battery" }, inverter];
    expect(restoreCart(saved)).toEqual([sets[0], inverter]);
  });

  it("rejects quantities above the allowed maximum", () => {
    expect(addLine([inverter], { ...inverter, quantity: 998 })).toBeNull();
    expect(cartSchema.safeParse([{ ...inverter, quantity: 0 }]).success).toBe(false);
  });
});
