import { describe, expect, it } from "vitest";
import type { ExtractedModel } from "./extraction-schema";
import { assessExtractedModel } from "./import-confidence";

function field(value: number | string | null, overrides: Record<string, unknown> = {}) {
  return {
    confidence: "high",
    evidence: "datasheet table",
    raw_unit: null,
    raw_value: value,
    source_label: "Electrical data",
    source_page: 2,
    status: value === null ? "not_found" : "extracted",
    unit: null,
    value,
    ...overrides,
  };
}

function pvModel(overrides: Record<string, unknown> = {}): ExtractedModel {
  return {
    exact_model: "TEST-550",
    fields: {
      betaVmpPercentPerC: field(-0.29),
      betaVocPercentPerC: field(-0.25),
      impA: field(13.1),
      iscA: field(13.9),
      maxSystemVoltageV: field(1500),
      pmaxWp: field(550),
      vmpV: field(42),
      vocV: field(50),
      ...overrides,
    },
    identifier_provenance: { method: "explicit" },
    trackers: [],
    warnings: [],
  } as unknown as ExtractedModel;
}

describe("assessExtractedModel for PV modules", () => {
  it("is confident when every critical value is present, cited and consistent", () => {
    const result = assessExtractedModel({ category: "pv_module", model: pvModel() });
    expect(result.reasons).toEqual([]);
    expect(result.hesitation).toBe(0);
    expect(result.confident).toBe(true);
  });

  it("rejects values that break Vmp x Imp ~ Pmax", () => {
    const result = assessExtractedModel({
      category: "pv_module",
      model: pvModel({ pmaxWp: field(600) }),
    });
    expect(result.confident).toBe(false);
    expect(result.reasons.join(" ")).toContain("ต่างจาก Pmax");
  });

  it("rejects Vmp at or above Voc", () => {
    const result = assessExtractedModel({
      category: "pv_module",
      model: pvModel({ vmpV: field(51), pmaxWp: field(668) }),
    });
    expect(result.confident).toBe(false);
  });

  it("rejects a missing critical value", () => {
    const result = assessExtractedModel({
      category: "pv_module",
      model: pvModel({ betaVocPercentPerC: field(null) }),
    });
    expect(result.confident).toBe(false);
    expect(result.reasons.join(" ")).toContain("betaVocPercentPerC");
  });

  it("rejects a critical value without a source page", () => {
    const result = assessExtractedModel({
      category: "pv_module",
      model: pvModel({ vocV: field(50, { source_page: null }) }),
    });
    expect(result.confident).toBe(false);
  });

  it("never lets derived betaVmp skip review", () => {
    const result = assessExtractedModel({
      category: "pv_module",
      model: pvModel({
        alphaIscPercentPerC: field(0.05),
        betaVmpPercentPerC: field(-0.29, { formula: "gamma - alpha", status: "derived" }),
        gammaPmaxPercentPerC: field(-0.34),
      }),
    });
    expect(result.confident).toBe(false);
  });

  it("tolerates one medium-confidence value but not a low one", () => {
    const medium = assessExtractedModel({
      category: "pv_module",
      model: pvModel({ iscA: field(13.9, { confidence: "medium" }) }),
    });
    const low = assessExtractedModel({
      category: "pv_module",
      model: pvModel({ iscA: field(13.9, { confidence: "low" }) }),
    });
    expect(medium.confident).toBe(true);
    expect(low.confident).toBe(false);
  });
});

describe("assessExtractedModel for inverters", () => {
  const tracker = {
    fields: {
      inputCount: field(2),
      maxOperatingCurrentA: field(16),
      maxShortCircuitCurrentA: field(24),
      mpptMaxV: field(850),
      mpptMinV: field(200),
    },
    tracker_index: 1,
  };
  const inverter = {
    exact_model: "INV-5K",
    fields: {
      inverterType: field("string"),
      maxDcPowerWp: field(7500),
      maxDcVoltageV: field(1100),
      maxRecommendedPvWp: field(null),
      ratedAcKw: field(5),
      startupVoltageV: field(120),
    },
    identifier_provenance: { method: "explicit" },
    trackers: [tracker],
    warnings: [],
  } as unknown as ExtractedModel;

  it("needs phase count with a page before it is confident", () => {
    expect(assessExtractedModel({ category: "inverter", model: inverter }).confident).toBe(false);
    const result = assessExtractedModel({
      category: "inverter",
      model: inverter,
      supplement: { phaseCount: 1, phaseCountSourcePage: "1" },
    });
    expect(result.reasons).toEqual([]);
    expect(result.confident).toBe(true);
  });

  it("asks for battery class on hybrid inverters", () => {
    const hybrid = {
      ...inverter,
      fields: { ...inverter.fields, inverterType: field("hybrid") },
    } as unknown as ExtractedModel;
    const without = assessExtractedModel({
      category: "inverter",
      model: hybrid,
      supplement: { phaseCount: 1, phaseCountSourcePage: "1" },
    });
    const withClass = assessExtractedModel({
      category: "inverter",
      model: hybrid,
      supplement: {
        batteryVoltageClass: "lv",
        batteryVoltageClassSourcePage: "1",
        phaseCount: 1,
        phaseCountSourcePage: "1",
      },
    });
    expect(without.confident).toBe(false);
    expect(withClass.confident).toBe(true);
  });

  it("rejects MPPT max above max DC voltage", () => {
    const bad = {
      ...inverter,
      trackers: [{ ...tracker, fields: { ...tracker.fields, mpptMaxV: field(1200) } }],
    } as unknown as ExtractedModel;
    const result = assessExtractedModel({
      category: "inverter",
      model: bad,
      supplement: { phaseCount: 1, phaseCountSourcePage: "1" },
    });
    expect(result.confident).toBe(false);
  });
});
