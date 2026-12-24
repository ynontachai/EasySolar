// Test-only synthetic fixture; never changes demo or production catalog verification.
import { demoInverters, demoPvModules } from "../../src/data/demo-catalog";
import { evaluateSizing } from "../../src/domain/sizing/engine";

export function verifiedSizing() {
  const verified = { verificationStatus: "verified" as const, verifiedAt: "2026-11-17T00:00:00.000Z" };
  return evaluateSizing({
    pvModule: { ...demoPvModules[0], datasheet: { ...demoPvModules[0].datasheet, ...verified } },
    inverter: { ...demoInverters[0], datasheet: { ...demoInverters[0].datasheet, ...verified } },
    assumptions: { tcellMinC: -10, tcellMaxC: 70, currentSafetyFactor: 1.25, targetDcPowerWp: 11000 },
  }, { calculationId: "checkout-synthetic-test", calculatedAt: "2026-11-17T00:00:00.000Z" });
}
