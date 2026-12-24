import { describe, expect, it } from "vitest";
import { demoInverters, demoPvModules } from "@/data/demo-catalog";
import { evaluateSizing } from "./engine";
import { evaluateCustomLayout, createDefaultCustomLayout } from "./custom-layout";
import { createMockSnapshot } from "@/domain/commerce/mock-checkout";
import { effectivePvPowerLimit } from "./pv-power-limit";

const verified = { verificationStatus: "verified" as const, verifiedAt: "2026-12-24T00:00:00Z" };
const pvModule = { ...demoPvModules[0], datasheet: { ...demoPvModules[0].datasheet, ...verified } };
const baseInverter = { ...demoInverters[0], datasheet: { ...demoInverters[0].datasheet, ...verified } };
const assumptions = { tcellMinC: -10, tcellMaxC: 70, currentSafetyFactor: 1.25, targetDcPowerWp: 15_000 };
const context = { calculationId: "cr01-golden", calculatedAt: "2026-12-24T00:00:00Z" };

describe("CR-01 unified PV power limits", () => {
  it.each([
    [13_000, 15_000, 13_000, "MAX_DC_POWER"],
    [15_000, 13_000, 13_000, "MAX_RECOMMENDED_PV"],
    [null, 15_000, 15_000, "MAX_RECOMMENDED_PV"],
    [13_000, null, 13_000, "MAX_DC_POWER"],
    [13_000, 13_000, 13_000, "MAX_DC_POWER"],
  ] as const)("max=%s recommended=%s => %s", (maxDcPowerWp, maxRecommendedPvWp, limitWp, basis) => {
    const inverter = { ...baseInverter, maxDcPowerWp, maxRecommendedPvWp };
    expect(effectivePvPowerLimit(inverter)).toEqual({ basis, limitWp });
    const result = evaluateSizing({ pvModule, inverter, assumptions }, context);
    expect(result.engineVersion).toBe("0.8.0");
    expect(result.blockingReasons).toEqual([]);
    expect(result.walkthrough.maxModules).toMatchObject({ basis, limitWp, modules: Math.floor(limitWp / pvModule.pmaxWp) });
    expect(result.walkthrough.inverterLimits).toMatchObject({ maxDcPowerWp, maxRecommendedPvWp });
    expect(result.candidates.length).toBeGreaterThan(0);
    for (const candidate of result.candidates) {
      expect(candidate.designTotalDcPowerWp).toBeLessThanOrEqual(limitWp);
      expect(candidate.findings).toContainEqual(expect.objectContaining({ ruleId: "R07_POWER", status: "PASS" }));
    }
    const custom = evaluateCustomLayout(result, createDefaultCustomLayout(result));
    expect(custom.effectivePvPowerWp).toBe(limitWp);
    expect(custom.powerStatus).toBe("PASS");
    expect(custom.overallStatus).toBe("PASS");
    expect(createMockSnapshot(result, {kind: "custom", layout: createDefaultCustomLayout(result)})).not.toBeNull();
  });
  it("fails custom over the recommended cap even below the hardware maximum", () => {
    const result = evaluateSizing({ pvModule, inverter: { ...baseInverter, maxDcPowerWp: 15_000, maxRecommendedPvWp: 13_000 }, assumptions }, context);
    const layout = [{ trackerIndex: 1, seriesModules: [12] }, { trackerIndex: 2, seriesModules: [12] }];
    const custom = evaluateCustomLayout(result, layout);
    expect(custom.totalDesignDcPowerWp).toBeGreaterThan(13_000);
    expect(custom.powerStatus).toBe("FAIL");
    expect(custom.moduleCountStatus).toBe("FAIL");
    expect(createMockSnapshot(result, {kind: "custom", layout})).toBeNull();
  });
  it("keeps voltage/current checks visible but no orderable recommendation when both values are absent", () => {
    const result = evaluateSizing({ pvModule, inverter: { ...baseInverter, maxDcPowerWp: null, maxRecommendedPvWp: null }, assumptions }, context);
    expect(result.overallStatus).toBe("INSUFFICIENT_DATA");
    expect(result.blockingReasons).toContain("Datasheet ไม่ระบุขีดจำกัดกำลัง PV");
    expect(result.candidates).toHaveLength(0);
    expect(result.walkthrough.maxModules).toBeNull();
    expect(result.walkthrough.temperature.vocColdV).not.toBeNull();
    expect(result.walkthrough.trackers[0].stringRows.length).toBeGreaterThan(0);
    const layout = [{ trackerIndex: 1, seriesModules: [11] }, { trackerIndex: 2, seriesModules: [11] }];
    const custom = evaluateCustomLayout(result, layout);
    expect(custom.powerStatus).toBe("INCOMPLETE");
    expect(custom.trackers[0].strings[0].vocStatus).toBe("PASS");
    expect(createMockSnapshot(result, {kind: "custom", layout})).toBeNull();
  });
  it("uses a reported recommended value, not a user-entered missing hard value", () => {
    const result = evaluateSizing({ pvModule, inverter: { ...baseInverter, maxDcPowerWp: null, maxRecommendedPvWp: 13_000 }, assumptions, overrides: { maxDcPowerWp: 1_000 } }, context);
    expect(result.walkthrough.maxModules?.limitWp).toBe(13_000);
    expect(result.overrides).toBeNull();
  });
});
