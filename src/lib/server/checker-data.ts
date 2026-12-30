import { demoInverters, demoPvModules } from "@/data/demo-catalog";
import type { CheckerEquipmentOption } from "@/components/checker-workspace";
import { evaluateSizing } from "@/domain/sizing/engine";
import { listPublishedCatalogItems } from "@/lib/server/datasheet-repository";
import { listPublishedDatasheetThumbnails } from "@/lib/server/datasheet-thumbnail-repository";
import { resolveInverter, resolvePvModule } from "@/lib/server/equipment-resolver";

export const DEFAULT_ASSUMPTIONS = {
  tcellMinC: -10,
  tcellMaxC: 70,
  currentSafetyFactor: 1.25,
  targetDcPowerWp: 11000,
};

function toDemoOption(
  item: (typeof demoPvModules)[number] | (typeof demoInverters)[number],
): CheckerEquipmentOption {
  const isPvModule = "pmaxWp" in item;
  return {
    batteryVoltageClass: null,
    datasheetPath: null,
    imageAlt: null,
    imageUrl: null,
    inverterType: isPvModule ? null : "string",
    isDemo: true,
    manufacturer: item.manufacturer,
    familyId: null,
    familyIdentifier: null,
    familyName: null,
    model: item.model,
    phaseCount: isPvModule ? null : 1,
    primarySpec: isPvModule ? `${item.pmaxWp} Wp` : `${item.ratedAcKw} kW`,
    revisionLabel: "Demo",
    secondarySpec: isPvModule
      ? `Voc ${item.vocV} V · Vmp ${item.vmpV} V`
      : `${item.trackers.length} MPPT · Max DC ${item.maxDcVoltageV} V`,
    value: item.id,
  };
}

// A category with published equipment shows only published items; demo data appears
// only while that category has nothing published yet.
export async function loadCatalogOptions() {
  const published = (await listPublishedCatalogItems()) ?? [];
  const thumbnails = await listPublishedDatasheetThumbnails(published.map((item) => item.revisionId));
  const allowDemo =
    process.env.NODE_ENV !== "production" ||
    (process.env.CI === "true" && process.env.EASYSOLAR_E2E_ALLOW_DEMO === "true");
  const toOption = (item: (typeof published)[number]): CheckerEquipmentOption => {
    const thumbnail = thumbnails.get(item.revisionId);
    const imageUrl = thumbnail ? `/api/v1/datasheet-thumbnails/${thumbnail.assetId}`
      : item.imageAssetId ? `/api/v1/product-media/${item.imageAssetId}` : null;
    return {
      batteryVoltageClass: item.batteryVoltageClass,
      datasheetPath: item.downloadPath,
      imageAlt: thumbnail?.altText ?? item.imageAlt,
      imageUrl,
      inverterType: item.inverterType,
      isDemo: false,
      manufacturer: item.manufacturer,
      familyId: item.familyId,
      familyIdentifier: item.familyIdentifier,
      familyName: item.familyName,
      model: item.exactModel,
      phaseCount: item.phaseCount,
      primarySpec: item.primarySpec,
      revisionLabel: item.revisionLabel,
      secondarySpec: item.secondarySpec,
      value: item.id,
    };
  };

  const publishedPv = published.filter((item) => item.category === "pv_module").map(toOption);
  const publishedInverters = published.filter((item) => item.category === "inverter").map(toOption);
  const pvOptions = publishedPv.length
    ? publishedPv
    : allowDemo
      ? demoPvModules.map(toDemoOption)
      : [];
  const inverterOptions = publishedInverters.length
    ? publishedInverters
    : allowDemo
      ? demoInverters.map(toDemoOption)
      : [];

  return { inverterOptions, pvOptions, hasPublished: publishedPv.length > 0 || publishedInverters.length > 0 };
}

export async function loadCheckerData() {
  const { inverterOptions, pvOptions, hasPublished } = await loadCatalogOptions();
  if (!pvOptions.length || !inverterOptions.length) {
    return {
      hasPublished,
      initialInverterId: "",
      initialPvModuleId: "",
      initialResult: null,
      inverterOptions,
      pvOptions,
    };
  }

  const [pvModule, inverter] = await Promise.all([
    resolvePvModule(pvOptions[0].value),
    resolveInverter(inverterOptions[0].value),
  ]);

  const initialResult =
    pvModule && inverter
      ? evaluateSizing(
          { pvModule, inverter, assumptions: DEFAULT_ASSUMPTIONS },
          { calculationId: "preview", calculatedAt: new Date().toISOString() },
        )
      : null;

  return {
    hasPublished,
    initialInverterId: inverterOptions[0].value,
    initialPvModuleId: pvOptions[0].value,
    initialResult,
    inverterOptions,
    pvOptions,
  };
}
