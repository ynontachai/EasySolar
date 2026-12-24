import type { InverterSpec } from "@/domain/catalog/types";

/** Product-owner CR-01: conservative cap from reported PV power values.
 * Keep the source (and original fields) distinct from the display label. */
export function effectivePvPowerLimit(inverter: Pick<InverterSpec, "maxDcPowerWp" | "maxRecommendedPvWp">) {
  const hard = inverter.maxDcPowerWp;
  const recommended = inverter.maxRecommendedPvWp;
  if (hard !== null && (recommended === null || hard <= recommended)) {
    return { basis: "MAX_DC_POWER" as const, limitWp: hard };
  }
  if (recommended !== null) {
    return { basis: "MAX_RECOMMENDED_PV" as const, limitWp: recommended };
  }
  return null;
}
