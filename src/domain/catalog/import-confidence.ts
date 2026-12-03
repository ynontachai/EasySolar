import {
  extractionModelToSpecDefaults,
  type ExtractedModel,
  type ExtractionCategory,
} from "./extraction-schema";
import {
  inverterSpecInputSchema,
  pvSpecInputSchema,
  type InverterSpecInput,
  type PvSpecInput,
} from "./spec-schemas";

// A model may only skip manual review when its hesitation index is at or below this value
// and no physics check or schema check fails. 0 means nothing was doubtful.
export const CONFIDENT_MAX_HESITATION = 10;

// Values the extraction template does not carry. The agent reads them from the PDF and sends
// them next to the extraction JSON. Missing values keep an inverter out of the confident group.
export interface InverterSupplement {
  batteryVoltageClass?: "hv" | "lv" | "none";
  batteryVoltageClassSourcePage?: string;
  phaseCount?: 1 | 3;
  phaseCountSourcePage?: string;
}

export interface ModelAssessment {
  confident: boolean;
  exactModel: string;
  hesitation: number;
  // Why the model is not confident, or what raised the index. Shown to the admin as-is.
  reasons: string[];
}

type SpecBuild =
  | { category: "pv_module"; spec: PvSpecInput }
  | { category: "inverter"; spec: InverterSpecInput }
  | { error: string };

const pvCriticalKeys = [
  "betaVocPercentPerC",
  "pmaxWp",
  "vocV",
  "vmpV",
  "iscA",
  "impA",
  "maxSystemVoltageV",
] as const;

const inverterCriticalKeys = ["maxDcVoltageV", "ratedAcKw", "startupVoltageV"] as const;

function numberOf(model: ExtractedModel, key: string) {
  const value = model.fields[key]?.value;
  return typeof value === "number" ? value : null;
}

function pvPhysicsErrors(model: ExtractedModel) {
  const errors: string[] = [];
  const voc = numberOf(model, "vocV");
  const vmp = numberOf(model, "vmpV");
  const isc = numberOf(model, "iscA");
  const imp = numberOf(model, "impA");
  const pmax = numberOf(model, "pmaxWp");
  const maxSystem = numberOf(model, "maxSystemVoltageV");

  if (voc !== null && vmp !== null && vmp >= voc) errors.push("Vmp ต้องน้อยกว่า Voc");
  if (isc !== null && imp !== null && imp >= isc) errors.push("Imp ต้องน้อยกว่า Isc");
  if (pmax !== null && vmp !== null && imp !== null) {
    const computed = vmp * imp;
    // Datasheet rounding and STC tolerance. A bigger gap means a misread column.
    if (Math.abs(computed - pmax) / pmax > 0.03) {
      errors.push(`Vmp × Imp = ${computed.toFixed(1)} W ต่างจาก Pmax ${pmax} W เกิน 3%`);
    }
  }
  if (voc !== null && maxSystem !== null && voc >= maxSystem) {
    errors.push("Voc ต้องน้อยกว่า Max system voltage");
  }
  return errors;
}

function inverterPhysicsErrors(model: ExtractedModel) {
  const errors: string[] = [];
  const maxDc = numberOf(model, "maxDcVoltageV");
  const startup = numberOf(model, "startupVoltageV");

  for (const tracker of model.trackers) {
    const min = tracker.fields.mpptMinV?.value;
    const max = tracker.fields.mpptMaxV?.value;
    const operating = tracker.fields.maxOperatingCurrentA?.value;
    const shortCircuit = tracker.fields.maxShortCircuitCurrentA?.value;
    const label = `MPPT ${tracker.tracker_index}`;
    if (typeof min === "number" && typeof max === "number") {
      if (min >= max) errors.push(`${label}: MPPT min ต้องน้อยกว่า MPPT max`);
      if (maxDc !== null && max > maxDc) errors.push(`${label}: MPPT max เกิน Max DC voltage`);
      if (startup !== null && startup > max) errors.push(`${label}: Startup voltage เกิน MPPT max`);
    }
    if (typeof operating === "number" && typeof shortCircuit === "number" && shortCircuit < operating) {
      errors.push(`${label}: Isc ต้องไม่น้อยกว่ากระแสใช้งาน`);
    }
  }
  return errors;
}

export function buildSpecFromExtraction(
  category: ExtractionCategory,
  model: ExtractedModel,
  supplement: InverterSupplement = {},
): SpecBuild {
  const defaults = extractionModelToSpecDefaults(model);
  const values = defaults.values;
  const pages = (key: string) => values[`sourcePages.${key}`] ?? "";

  if (category === "pv_module") {
    const parsed = pvSpecInputSchema.safeParse({
      alphaIscPercentPerC: values.alphaIscPercentPerC ?? "",
      betaVmpDerivation: values.betaVmpDerivation ?? "",
      betaVmpPercentPerC: values.betaVmpPercentPerC ?? "",
      betaVmpSource: values.betaVmpSource ?? "missing",
      betaVocPercentPerC: values.betaVocPercentPerC ?? "",
      bifacialityFactor: values.bifacialityFactor ?? "",
      gammaPmaxPercentPerC: values.gammaPmaxPercentPerC ?? "",
      impA: values.impA ?? "",
      iscA: values.iscA ?? "",
      maxSystemVoltageV: values.maxSystemVoltageV ?? "",
      pmaxWp: values.pmaxWp ?? "",
      sourcePages: {
        alphaIscPercentPerC: pages("alphaIscPercentPerC"),
        betaVmpPercentPerC: pages("betaVmpPercentPerC"),
        betaVocPercentPerC: pages("betaVocPercentPerC"),
        gammaPmaxPercentPerC: pages("gammaPmaxPercentPerC"),
        impA: pages("impA"),
        iscA: pages("iscA"),
        maxSystemVoltageV: pages("maxSystemVoltageV"),
        pmaxWp: pages("pmaxWp"),
        vmpV: pages("vmpV"),
        vocV: pages("vocV"),
      },
      sourceUrl: "",
      vmpV: values.vmpV ?? "",
      vocV: values.vocV ?? "",
    });
    return parsed.success
      ? { category, spec: parsed.data }
      : { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  const inverterType = values.inverterType;
  const batteryVoltageClass =
    inverterType === "hybrid" ? supplement.batteryVoltageClass : "none";
  const parsed = inverterSpecInputSchema.safeParse({
    batteryVoltageClass,
    inverterType,
    maxDcPowerWp: values.maxDcPowerWp ?? "",
    maxDcVoltageV: values.maxDcVoltageV ?? "",
    maxRecommendedPvWp: values.maxRecommendedPvWp ?? "",
    phaseCount: supplement.phaseCount === undefined ? undefined : String(supplement.phaseCount),
    ratedAcKw: values.ratedAcKw ?? "",
    sourcePages: {
      batteryVoltageClass: supplement.batteryVoltageClassSourcePage ?? "",
      maxDcPowerWp: pages("maxDcPowerWp"),
      maxDcVoltageV: pages("maxDcVoltageV"),
      maxRecommendedPvWp: pages("maxRecommendedPvWp"),
      mpptOperatingCurrent: pages("mpptOperatingCurrent"),
      mpptRange: pages("mpptRange"),
      mpptShortCircuitCurrent: pages("mpptShortCircuitCurrent"),
      mpptTopology: pages("mpptTopology"),
      phaseCount: supplement.phaseCountSourcePage ?? "",
      ratedAcKw: pages("ratedAcKw"),
      startupVoltageV: pages("startupVoltageV"),
    },
    sourceUrl: "",
    startupVoltageV: values.startupVoltageV ?? "",
    trackers: defaults.trackers.map((tracker) => ({
      inputCount: tracker.inputCount ?? "",
      maxOperatingCurrentA: tracker.maxOperatingCurrentA ?? "",
      maxShortCircuitCurrentA: tracker.maxShortCircuitCurrentA ?? "",
      mpptMaxV: tracker.mpptMaxV ?? "",
      mpptMinV: tracker.mpptMinV ?? "",
    })),
  });
  return parsed.success
    ? { category, spec: parsed.data }
    : { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
}

export function assessExtractedModel(input: {
  category: ExtractionCategory;
  model: ExtractedModel;
  supplement?: InverterSupplement;
}): ModelAssessment {
  const { category, model } = input;
  const reasons: string[] = [];
  let hesitation = 0;
  const add = (points: number, reason: string) => {
    hesitation += points;
    reasons.push(reason);
  };

  const criticalKeys = category === "pv_module" ? pvCriticalKeys : inverterCriticalKeys;
  for (const key of criticalKeys) {
    const field = model.fields[key];
    if (!field || field.value === null) {
      add(40, `${key}: ไม่พบค่า`);
      continue;
    }
    if (field.status === "ambiguous" || field.status === "conflict") {
      add(30, `${key}: ค่าคลุมเครือหรือขัดแย้ง`);
    }
    if (field.status === "derived") add(25, `${key}: เป็นค่า derived`);
    if (field.confidence === "low") add(40, `${key}: ความมั่นใจต่ำ`);
    if (field.confidence === "medium") add(10, `${key}: ความมั่นใจปานกลาง`);
    if (field.source_page === null) add(30, `${key}: ไม่มีหน้าอ้างอิง`);
    if (!field.evidence) add(10, `${key}: ไม่มีข้อความหลักฐาน`);
  }

  for (const [key, field] of Object.entries(model.fields)) {
    if ((criticalKeys as readonly string[]).includes(key)) continue;
    if (field.status === "ambiguous" || field.status === "conflict") {
      add(15, `${key}: ค่าคลุมเครือหรือขัดแย้ง`);
    }
  }

  // Derived βVmp needs a Super Admin approval, so it never skips review.
  if (model.fields.betaVmpPercentPerC?.status === "derived") {
    add(60, "βVmp เป็นค่า derived ต้องให้ Super Admin อนุมัติ");
  }

  if (model.identifier_provenance.method === "composed") {
    add(20, "ชื่อ Model ถูกประกอบจากตาราง power variant");
  }
  if (model.warnings.length > 0) {
    add(Math.min(30, model.warnings.length * 10), `AI แจ้งเตือน ${model.warnings.length} รายการ`);
  }

  if (category === "inverter") {
    if (model.trackers.length === 0) add(40, "ไม่พบข้อมูล MPPT");
    if (input.supplement?.phaseCount === undefined || !input.supplement.phaseCountSourcePage) {
      add(40, "ไม่มีจำนวน Phase พร้อมหน้าอ้างอิง");
    }
    if (
      model.fields.inverterType?.value === "hybrid" &&
      (!input.supplement?.batteryVoltageClass || !input.supplement.batteryVoltageClassSourcePage)
    ) {
      add(40, "Hybrid ไม่มีระดับแรงดันแบตเตอรี่พร้อมหน้าอ้างอิง");
    }
  }

  const physicsErrors =
    category === "pv_module" ? pvPhysicsErrors(model) : inverterPhysicsErrors(model);
  for (const error of physicsErrors) add(100, `เช็คฟิสิกส์ไม่ผ่าน: ${error}`);

  const build = buildSpecFromExtraction(category, model, input.supplement);
  if ("error" in build) add(100, `Schema ไม่ผ่าน: ${build.error}`);

  const capped = Math.min(100, hesitation);
  return {
    confident: capped <= CONFIDENT_MAX_HESITATION,
    exactModel: model.exact_model,
    hesitation: capped,
    reasons,
  };
}
