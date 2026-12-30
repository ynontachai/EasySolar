"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AlertTriangle, Check, ChevronRight, Download, X } from "lucide-react";
import {
  MAX_RECOMMENDED_DC_AC_RATIO,
  MIN_RECOMMENDED_DC_AC_RATIO,
} from "@/domain/sizing/constants";
import type { RuleFinding, RuleStatus, SizingResult } from "@/domain/sizing/types";
import { CustomConnectionDesigner } from "@/components/custom-connection-designer";
import { useRouter } from "next/navigation";
import { addToCart } from "./cart-store";
import { setLine } from "@/domain/commerce/cart";
import { getMaxUsableStrings, type CustomTrackerLayout } from "@/domain/sizing/custom-layout";
import { canSelectCandidate, createMockSnapshot, type MockSelection } from "@/domain/commerce/mock-checkout";
import { ThemeSelect } from "@/components/theme-select";

export interface CheckerEquipmentOption {
  batteryVoltageClass: "lv" | "hv" | null;
  datasheetPath: string | null;
  imageAlt: string | null;
  imageUrl: string | null;
  inverterType: string | null;
  isDemo: boolean;
  manufacturer: string;
  familyId: string | null;
  familyIdentifier: string | null;
  familyName: string | null;
  model: string;
  phaseCount: 1 | 3 | null;
  primarySpec: string;
  revisionLabel: string;
  secondarySpec: string;
  value: string;
}

interface CheckerWorkspaceProps {
  initialInverterId: string;
  initialPvModuleId: string;
  initialResult: SizingResult;
  inverterOptions: CheckerEquipmentOption[];
  lineOaUrl?: string;
  pvOptions: CheckerEquipmentOption[];
}

interface SpecRow {
  label: string;
  source?: "DATASHEET" | "DERIVED" | "USER_OVERRIDE" | "SYSTEM_OVERRIDE" | "MISSING";
  value: string;
}

const inverterTypeLabels: Record<string, string> = {
  hybrid: "Hybrid",
  micro: "Microinverter",
  string: "On Grid",
};

function StatusMark({ status }: { status: RuleStatus }) {
  const isPass = status === "PASS";
  const isWarning = status === "WARNING" || status === "INCOMPLETE";
  const label = isPass ? "ผ่าน" : status === "WARNING" ? "คำเตือน" : status === "INCOMPLETE" ? "ข้อมูลไม่ครบ" : "ไม่ผ่าน";
  return (
    <span className={`mark mark--${isPass ? "pass" : isWarning ? "warning" : "fail"}`} role="img" aria-label={label}>
      {isPass ? <Check size={14} aria-hidden="true" /> : isWarning ? <AlertTriangle size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
    </span>
  );
}

function Pass({ ok }: { ok: boolean }) {
  return <StatusMark status={ok ? "PASS" : "FAIL"} />;
}

function PvModulePicker({
  onChange,
  options,
  value,
}: {
  onChange: (value: string) => void;
  options: CheckerEquipmentOption[];
  value: string;
}) {
  const selectedOption = options.find((option) => option.value === value) ?? options[0];
  const selectedManufacturer = selectedOption?.manufacturer ?? "";
  const selectedFamilyKey = selectedOption?.familyId ?? selectedOption?.model ?? "";
  const manufacturers = [...new Set(options.map((option) => option.manufacturer))];
  const families = Array.from(
    new Map(
      options
        .filter((option) => option.manufacturer === selectedManufacturer)
        .map((option) => [
          option.familyId ?? option.model,
          {
            identifier: option.familyIdentifier,
            key: option.familyId ?? option.model,
            name: option.familyName ?? option.model,
          },
        ]),
    ).values(),
  );
  const sizes = options.filter(
    (option) =>
      option.manufacturer === selectedManufacturer &&
      (option.familyId ?? option.model) === selectedFamilyKey,
  );

  function selectFirstSize(manufacturer: string, familyKey: string) {
    const firstSize = options.find(
      (option) =>
        option.manufacturer === manufacturer &&
        (option.familyId ?? option.model) === familyKey,
    );
    if (firstSize) onChange(firstSize.value);
  }

  function selectManufacturer(manufacturer: string) {
    const availableFamilies = options
      .filter((option) => option.manufacturer === manufacturer)
      .map((option) => option.familyId ?? option.model);
    const nextFamily = availableFamilies.includes(selectedFamilyKey)
      ? selectedFamilyKey
      : availableFamilies[0];
    if (nextFamily) selectFirstSize(manufacturer, nextFamily);
  }

  return (
    <div className="picker picker--pv-module">
      <h2>ข้อมูลแผง PV</h2>
      <p className="picker__hint">เลือกยี่ห้อ รุ่น และกำลังแผงตามลำดับ</p>
      <div className="pv-module-picker__filters">
        <div className="field-group">
          <label htmlFor="pv-module-manufacturer">ยี่ห้อ</label>
          <ThemeSelect
            id="pv-module-manufacturer"
            onValueChange={selectManufacturer}
            options={manufacturers.map((manufacturer) => ({
              label: manufacturer,
              value: manufacturer,
            }))}
            placeholder="เลือกยี่ห้อ"
            value={selectedManufacturer}
          />
        </div>
        <div className="field-group">
          <label htmlFor="pv-module-model">รุ่น</label>
          <ThemeSelect
            id="pv-module-model"
            onValueChange={(familyKey) => selectFirstSize(selectedManufacturer, familyKey)}
            options={families.map((family) => ({
              description: family.identifier ?? undefined,
              label: family.name,
              value: family.key,
            }))}
            placeholder="เลือกรุ่น"
            showSelectedDescription={false}
            value={selectedFamilyKey}
          />
        </div>
      </div>
      <div className="field-group pv-module-picker__size">
        <label htmlFor="pv-module-size">กำลังแผง</label>
        <ThemeSelect
          emptyMessage="ไม่พบกำลังแผงที่ตรงกับยี่ห้อและรุ่นที่เลือก"
          id="pv-module-size"
          onValueChange={onChange}
          options={sizes.map((option) => ({
            description: `${option.model} · ${option.secondarySpec}`,
            imageUrl: option.imageUrl,
            label: option.primarySpec,
            value: option.value,
          }))}
          placeholder="เลือกกำลังแผง"
          value={value}
        />
        <p className="field-help">กำลังและ Exact model ที่แสดงตรงกับรุ่นที่เลือก</p>
      </div>
    </div>
  );
}

function InverterPicker({
  onChange,
  options,
  value,
}: {
  onChange: (value: string) => void;
  options: CheckerEquipmentOption[];
  value: string;
}) {
  const selectedOption = options.find((option) => option.value === value) ?? options[0];
  const selectedManufacturer = selectedOption?.manufacturer ?? "";
  const selectedType = selectedOption?.inverterType ?? "";
  const manufacturers = [...new Set(options.map((option) => option.manufacturer))];
  const types = [...new Set(
    options
      .filter((option) => option.manufacturer === selectedManufacturer)
      .map((option) => option.inverterType)
      .filter((type): type is string => Boolean(type)),
  )];
  const models = options.filter(
    (option) =>
      option.manufacturer === selectedManufacturer && option.inverterType === selectedType,
  );

  function selectFirstModel(manufacturer: string, inverterType: string) {
    const firstModel = options.find(
      (option) =>
        option.manufacturer === manufacturer && option.inverterType === inverterType,
    );
    if (firstModel) onChange(firstModel.value);
  }

  function selectManufacturer(manufacturer: string) {
    const availableTypes = options
      .filter((option) => option.manufacturer === manufacturer)
      .map((option) => option.inverterType)
      .filter((type): type is string => Boolean(type));
    const nextType = availableTypes.includes(selectedType) ? selectedType : availableTypes[0];
    if (nextType) selectFirstModel(manufacturer, nextType);
  }

  return (
    <div className="picker picker--inverter">
      <h2>ข้อมูลอินเวอร์เตอร์</h2>
      <p className="picker__hint">เลือกตามลำดับเพื่อค้นหารุ่นได้เร็วขึ้น</p>
      <div className="inverter-picker__filters">
        <div className="field-group">
          <label htmlFor="inverter-manufacturer">ยี่ห้อ</label>
          <ThemeSelect
            id="inverter-manufacturer"
            onValueChange={selectManufacturer}
            options={manufacturers.map((manufacturer) => ({
              label: manufacturer,
              value: manufacturer,
            }))}
            placeholder="เลือกยี่ห้อ"
            value={selectedManufacturer}
          />
        </div>
        <div className="field-group">
          <label htmlFor="inverter-type">ประเภท</label>
          <ThemeSelect
            id="inverter-type"
            onValueChange={(nextType) => selectFirstModel(selectedManufacturer, nextType)}
            options={types.map((type) => ({
              label: inverterTypeLabels[type] ?? type,
              value: type,
            }))}
            placeholder="เลือกประเภท"
            value={selectedType}
          />
        </div>
      </div>
      <div className="field-group inverter-picker__model">
        <label htmlFor="inverter-model">รุ่น</label>
        <ThemeSelect
          emptyMessage="ไม่พบรุ่นที่ตรงกับยี่ห้อและประเภทที่เลือก"
          id="inverter-model"
          onValueChange={onChange}
          options={models.map((option) => ({
            description: [
              option.primarySpec,
              option.phaseCount ? `${option.phaseCount} Phase` : "ไม่ระบุ Phase",
              option.inverterType === "hybrid"
                ? option.batteryVoltageClass?.toUpperCase() ?? "ไม่ระบุ LV/HV"
                : "ไม่ใช้แบตเตอรี่",
            ].join(" · "),
            imageUrl: option.imageUrl,
            label: option.model,
            value: option.value,
          }))}
          placeholder="เลือกรุ่น"
          value={value}
        />
        <p className="field-help">รุ่นที่แสดงตรงกับยี่ห้อและประเภทที่เลือก</p>
      </div>
    </div>
  );
}

function SpecCard({
  option,
  rows,
  title,
}: {
  option: CheckerEquipmentOption | undefined;
  rows: SpecRow[];
  title: string;
}) {
  return (
    <article className="spec-card">
      <h3>{title}</h3>
      <p className="spec-card__meta">
        Revision {option?.revisionLabel ?? "ไม่ทราบ"} · {option?.isDemo ? "ข้อมูลทดลอง · ยังไม่ verified" : "ตรวจสอบและเผยแพร่แล้ว"}
      </p>
      <div className="spec-card__body">
        <div className={`spec-card__image${option?.imageUrl ? "" : " spec-card__image--empty"}`}>
          {option?.imageUrl ? (
            <Image alt={option.imageAlt ?? ""} fill sizes="96px" src={option.imageUrl} unoptimized />
          ) : null}
        </div>
        <dl>
          {rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>
                {row.value}
                {row.source ? (
                  <small className={`spec-source spec-source--${row.source.toLowerCase()}`}>
                    {row.source === "DATASHEET"
                      ? "Datasheet"
                      : row.source === "DERIVED"
                        ? "Derived · อนุมัติแล้ว"
                        : row.source === "USER_OVERRIDE"
                          ? "ผู้ใช้กรอก"
                          : row.source === "SYSTEM_OVERRIDE"
                            ? "System override"
                            : "ไม่พบ"}
                  </small>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      {option?.datasheetPath ? (
        <a className="spec-card__download" href={option.datasheetPath}>
          <Download size={16} aria-hidden="true" /> ดาวน์โหลด Datasheet
        </a>
      ) : (
        <p className="spec-card__note">
          {option?.isDemo ? "ข้อมูลตัวอย่างสำหรับทดลอง" : "ยังไม่มีไฟล์ Datasheet"}
        </p>
      )}
    </article>
  );
}

function ConnectionLayout({ candidate }: { candidate: SizingResult["candidates"][number] }) {
  return (
    <div className="connection-layout">
      {candidate.mpptConfigurations.map((configuration) => (
        <section className="connection-mppt" key={configuration.trackerIndex}>
          <div className="connection-mppt__strings">
            {Array.from({ length: configuration.parallelStrings }, (_, stringIndex) => (
              <div className="connection-string" key={stringIndex}>
                <span>String {stringIndex + 1}</span>
                <div
                  aria-label={`${configuration.seriesModules} แผงต่ออนุกรม`}
                  className="connection-string__modules"
                  role="img"
                >
                  {Array.from({ length: configuration.seriesModules }, (_, moduleIndex) => (
                    <i aria-hidden="true" key={moduleIndex} />
                  ))}
                </div>
                <strong>{configuration.seriesModules} แผง</strong>
              </div>
            ))}
          </div>
          <div aria-hidden="true" className="connection-mppt__wire" />
          <div className="connection-mppt__target">
            <small>INVERTER</small>
            <strong>MPPT {configuration.trackerIndex}</strong>
            <span>{configuration.parallelStrings} String</span>
          </div>
        </section>
      ))}
    </div>
  );
}

function Step({ children, number, title }: { children: React.ReactNode; number: number; title: string }) {
  return (
    <section className="calc-step">
      <h3>
        <span>{number}</span> {title}
      </h3>
      {children}
    </section>
  );
}

function FindingRow({ finding }: { finding: RuleFinding }) {
  return (
    <li>
      <StatusMark status={finding.status} />
      <span>
        <strong>{finding.label}</strong>
        <small>
          {finding.measured} · เกณฑ์ {finding.limit}
        </small>
        <small>{finding.rationale}</small>
      </span>
    </li>
  );
}

function optionalNumber(value: string) {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

type TrackerWalkthrough = SizingResult["walkthrough"]["trackers"][number];

function groupTrackersBySeriesRange(trackers: TrackerWalkthrough[]) {
  const groups = new Map<string, TrackerWalkthrough[]>();

  for (const tracker of trackers) {
    const range = tracker.seriesRange;
    const key = [
      tracker.mpptMinV,
      tracker.mpptMaxV,
      range.voltageCeilingV,
      range.maxModulesByColdVoc,
      range.maxModulesByColdVmp,
      range.maxModules,
      range.minModulesByMppt,
      range.minModulesByStartup,
      range.minModules,
    ].join("|");
    const group = groups.get(key) ?? [];
    group.push(tracker);
    groups.set(key, group);
  }

  return [...groups.values()];
}

type Candidate = SizingResult["candidates"][number];

function EngineeringDrawer({ candidate, onDismiss, onFormula }: {
  candidate: Candidate; onDismiss: () => void; onFormula: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  function dismiss() {
    // Close while the dialog is still attached so the browser restores focus.
    ref.current?.close();
    onDismiss();
  }
  return (
    <dialog ref={ref} className="engineering-drawer" aria-labelledby="drawer-title"
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      onClick={(event) => { if (event.target === event.currentTarget) dismiss(); }}>
      <div>
        <header>
          <h2 id="drawer-title">ผลตรวจแบบที่ {candidate.rank}</h2>
          <button type="button" onClick={dismiss}><X size={18} /> กลับ</button>
        </header>
        <p>{candidate.totalModules} แผง · {(candidate.totalDcPowerWp / 1000).toFixed(2)} kWp · DC/AC {candidate.designDcAcRatio.toFixed(2)}</p>
        <button className="text-link" onClick={() => { ref.current?.close(); onFormula(); }}>ดูสเปกและสูตรที่ใช้ร่วมกัน <ChevronRight size={16} /></button>
        <ul className="calc__rows calc__rows--findings">
          {candidate.findings.map((finding, index) => <FindingRow key={index} finding={finding} />)}
        </ul>
      </div>
    </dialog>
  );
}

function CandidateMetrics({ candidate }: { candidate: Candidate }) {
  const checks = [
    ["R01_COLD_VOC", "Voc เย็น"], ["R02_HOT_VMP", "Vmp ร้อน"],
    ["R05_OPERATING_CURRENT", "Imp"], ["R06_SHORT_CIRCUIT_CURRENT", "Isc"],
  ];
  return <>
    <dl className="design-metrics">
      {checks.map(([rule, label]) => {
        const rows = candidate.findings.filter((finding) => finding.ruleId === rule);
        const values = [...new Set(rows.map((row) => row.measured))];
        const measurements = values.length > 1
          ? rows.map((row) => `${row.label.split(" · ").at(-1)} · ${row.measured}`).join(" / ")
          : values[0];
        return <div key={rule}><dt>{label}</dt><dd>{measurements || "ข้อมูลไม่ครบ"}</dd></div>;
      })}
    </dl>
    {candidate.findings.filter((row) => row.status !== "PASS" && row.group !== "SCOPE").map((row, i) => (
      <p className="notice" key={i}>{row.label} · {row.measured}</p>
    ))}
  </>;
}

function LimitsSummary({ result }: { result: SizingResult }) {
  const { maxModules, trackers } = result.walkthrough;
  const ranges = trackers.map(({ seriesRange: { minModules, maxModules } }) =>
    minModules === null || maxModules === null ? "ข้อมูลไม่ครบ" : minModules > maxModules ? "ไม่มีช่วงที่ใช้ได้" : `${minModules}–${maxModules}`);
  function summarize(values: string[]) {
    if (new Set(values).size === 1) return values[0];
    return values.map((value, i) => `#${trackers[i].trackerIndex} · ${value}`).join(" / ") || "—";
  }
  return (
    <section className="limits">
      <h2>ผลคำนวณเบื้องต้น</h2>
      <dl className="design-metrics">
        <div><dt>แผงสูงสุดตามกำลัง PV</dt><dd>{maxModules ? `${maxModules.modules} แผง` : "ไม่ระบุ"}</dd></div>
        <div><dt>แผงต่อ String</dt><dd>{summarize(ranges)}</dd></div>
        <div><dt>String สูงสุดต่อ MPPT</dt><dd>{summarize(trackers.map((tracker) => String(getMaxUsableStrings(tracker))))}</dd></div>
        <div><dt>จำนวน MPPT</dt><dd>{trackers.length}</dd></div>
      </dl>
    </section>
  );
}

// Keep the in-progress design in this browser tab across client-side cart navigation.
type ReturnDesign = {
  result: SizingResult;
  custom?: CustomTrackerLayout[];
  target: string;
  fields: {
    tcellMinC: number; tcellMaxC: number; targetDcPowerKw: number; currentSafetyFactor: number;
    overrideMaxDcPowerKw: string; overrideStartupVoltageV: string; overrideBetaVocPercent: string;
    overrideBetaVmpPercent: string; bifacialMode: "" | "USER_DESIGN_CASE"; rearGainPercent: string;
    rearPmaxWp: string; rearVocV: string; rearVmpV: string; rearIscA: string; rearImpA: string;
  };
};
let returnDesign: ReturnDesign | undefined;

export function CheckerWorkspace({
  initialInverterId,
  initialPvModuleId,
  initialResult,
  inverterOptions,
  lineOaUrl,
  pvOptions,
}: CheckerWorkspaceProps) {
  const router = useRouter();
  const [saved] = useState(() => {
    const draft = returnDesign;
    if (!draft || !inverterOptions.some((item) => item.value === draft.result.equipment.inverter.id)
      || !pvOptions.some((item) => item.value === draft.result.equipment.pvModule.id)) return undefined;
    return draft;
  });
  const [custom, setCustom] = useState(Boolean(saved?.custom));
  const [detail, setDetail] = useState<Candidate | null>(null);
  const formulas = useRef<HTMLDetailsElement>(null);
  const [cartError, setCartError] = useState("");
  useEffect(() => {
    if (!saved) return;
    const frame = requestAnimationFrame(() => {
      const action = document.getElementById(saved.target);
      action?.focus({ preventScroll: true });
      action?.scrollIntoView({ block: "center", behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [saved]);
  const [tcellMinC, setTcellMinC] = useState(saved?.fields.tcellMinC ?? -10);
  const [tcellMaxC, setTcellMaxC] = useState(saved?.fields.tcellMaxC ?? 70);
  const [targetDcPowerKw, setTargetDcPowerKw] = useState(saved?.fields.targetDcPowerKw ?? 11);
  const [currentSafetyFactor, setCurrentSafetyFactor] = useState(saved?.fields.currentSafetyFactor ?? 1.25);
  const [pvModule, setPvModule] = useState(saved?.result.equipment.pvModule.id ?? initialPvModuleId);
  const [inverter, setInverter] = useState(saved?.result.equipment.inverter.id ?? initialInverterId);
  const [result, setResult] = useState(saved?.result ?? initialResult);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [overrideMaxDcPowerKw, setOverrideMaxDcPowerKw] = useState(saved?.fields.overrideMaxDcPowerKw ?? "");
  const [overrideStartupVoltageV, setOverrideStartupVoltageV] = useState(saved?.fields.overrideStartupVoltageV ?? "");
  const [overrideBetaVocPercent, setOverrideBetaVocPercent] = useState(saved?.fields.overrideBetaVocPercent ?? "");
  const [overrideBetaVmpPercent, setOverrideBetaVmpPercent] = useState(saved?.fields.overrideBetaVmpPercent ?? "");
  const [bifacialMode, setBifacialMode] = useState<"" | "USER_DESIGN_CASE">(saved?.fields.bifacialMode ?? "");
  const [rearGainPercent, setRearGainPercent] = useState(saved?.fields.rearGainPercent ?? "");
  const [rearPmaxWp, setRearPmaxWp] = useState(saved?.fields.rearPmaxWp ?? "");
  const [rearVocV, setRearVocV] = useState(saved?.fields.rearVocV ?? "");
  const [rearVmpV, setRearVmpV] = useState(saved?.fields.rearVmpV ?? "");
  const [rearIscA, setRearIscA] = useState(saved?.fields.rearIscA ?? "");
  const [rearImpA, setRearImpA] = useState(saved?.fields.rearImpA ?? "");
  const latestRequest = useRef(0);
  const editVersion = useRef(0);
  const [assumptionsDirty, setAssumptionsDirty] = useState(false);
  function addDesign(selection: MockSelection) {
    if (!resultIsCurrent || assumptionsDirty) return;
    const snapshot = createMockSnapshot(result, selection);
    if (!snapshot) return;
    if (!addToCart(setLine(snapshot))) {
      setCartError("เพิ่มได้สูงสุด 999 ชุดต่อรายการ");
      return;
    }
    returnDesign = {
      result, custom: selection.kind === "custom" ? selection.layout : undefined,
      target: selection.kind === "custom" ? "add-custom" : `add-${selection.candidateId}`,
      fields: { tcellMinC, tcellMaxC, targetDcPowerKw, currentSafetyFactor, overrideMaxDcPowerKw, overrideStartupVoltageV, overrideBetaVocPercent, overrideBetaVmpPercent, bifacialMode, rearGainPercent, rearPmaxWp, rearVocV, rearVmpV, rearIscA, rearImpA },
    };
    router.push("/cart?from=checker");
  }

  function clearOverrides() {
    setOverrideMaxDcPowerKw("");
    setOverrideStartupVoltageV("");
    setOverrideBetaVocPercent("");
    setOverrideBetaVmpPercent("");
    setBifacialMode("");
    setRearGainPercent("");
    setRearPmaxWp("");
    setRearVocV("");
    setRearVmpV("");
    setRearIscA("");
    setRearImpA("");
  }

  async function calculate(next: { inverter?: string; pvModule?: string; resetOverrides?: boolean } = {}) {
    const pvModuleId = next.pvModule ?? pvModule;
    const inverterId = next.inverter ?? inverter;
    const requestId = ++latestRequest.current;
    const submittedVersion = editVersion.current;
    returnDesign = undefined;
    setCartError("");
    setIsLoading(true);
    setErrorMessage("");

    try {
      const maxDcPowerKw = optionalNumber(overrideMaxDcPowerKw);
      const startupVoltageV = optionalNumber(overrideStartupVoltageV);
      const betaVocPercent = optionalNumber(overrideBetaVocPercent);
      const betaVmpPercent = optionalNumber(overrideBetaVmpPercent);
      const bifacial = bifacialMode === "USER_DESIGN_CASE"
          ? {
              impA: Number(rearImpA),
              iscA: Number(rearIscA),
              mode: "USER_DESIGN_CASE" as const,
              pmaxWp: Number(rearPmaxWp),
              rearGainFraction: Number(rearGainPercent) / 100,
              vmpV: Number(rearVmpV),
              vocV: Number(rearVocV),
            }
          : undefined;
      const overrides = next.resetOverrides
        ? undefined
        : {
            ...(maxDcPowerKw === undefined ? {} : { maxDcPowerWp: maxDcPowerKw * 1000 }),
            ...(startupVoltageV === undefined ? {} : { startupVoltageV }),
            ...(betaVocPercent === undefined ? {} : { betaVocPerC: betaVocPercent / 100 }),
            ...(betaVmpPercent === undefined ? {} : { betaVmpPerC: betaVmpPercent / 100 }),
            ...(bifacial ? { bifacial } : {}),
          };
      const response = await fetch("/api/v1/sizing/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pvModuleId,
          inverterId,
          ...(overrides && Object.keys(overrides).length ? { overrides } : {}),
          assumptions: {
            tcellMinC,
            tcellMaxC,
            currentSafetyFactor,
            targetDcPowerWp: targetDcPowerKw * 1000,
          },
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message ?? "ไม่สามารถคำนวณได้");
      if (requestId === latestRequest.current) {
        setResult(payload as SizingResult);
        setAssumptionsDirty(submittedVersion !== editVersion.current);
      }
    } catch (error) {
      if (requestId === latestRequest.current) {
        setErrorMessage(error instanceof Error ? error.message : "เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ");
      }
    } finally {
      if (requestId === latestRequest.current) setIsLoading(false);
    }
  }

  const wt = result.walkthrough;
  const pv = wt.pvModule;
  const design = wt.designElectricals;
  const calculationVmpV = design?.vmpV ?? pv.vmpV;
  const calculationVocV = design?.vocV ?? pv.vocV;
  const inv = wt.inverterLimits;
  const pvOption = pvOptions.find((option) => option.value === result.equipment.pvModule.id);
  const inverterOption = inverterOptions.find((option) => option.value === result.equipment.inverter.id);
  const bestCandidate = result.candidates[0];
  const hasUserOverrides = result.overrides !== null;
  const resultMatchesSelection = result.equipment.inverter.id === inverter && result.equipment.pvModule.id === pvModule;
  const resultIsCurrent = resultMatchesSelection && !isLoading && !errorMessage;
  const canOrder = resultIsCurrent && !assumptionsDirty && result.overallStatus === "PRELIMINARY_COMPATIBLE" && Boolean(bestCandidate) && result.blockingReasons.length === 0;
  const trackerSeriesGroups = groupTrackersBySeriesRange(wt.trackers);

  return (
    <div className="calc">
      <div className="calc__pickers">
        <InverterPicker
          onChange={(value) => {
            if (value === inverter) return;
            setInverter(value);
            clearOverrides();
            void calculate({ inverter: value, resetOverrides: true });
          }}
          options={inverterOptions}
          value={inverter}
        />
        <PvModulePicker
          onChange={(value) => {
            if (value === pvModule) return;
            setPvModule(value);
            clearOverrides();
            void calculate({ pvModule: value, resetOverrides: true });
          }}
          options={pvOptions}
          value={pvModule}
        />
      </div>

      <div aria-live="polite" className="calc__status">
        {isLoading ? <p>กำลังคำนวณ…</p> : null}
        {errorMessage ? (
          <div className="calc__error">
            <p className="form-error" role="alert">{errorMessage} · ยังไม่มีผลคำนวณล่าสุด</p>
            <button className="button button--outline" type="button" onClick={() => void calculate({ resetOverrides: !resultMatchesSelection })}>
              ลองคำนวณอีกครั้ง
            </button>
          </div>
        ) : null}
      </div>

      {resultIsCurrent && assumptionsDirty && <p role="status" className="notice">กำลังแสดงผลเดิม กรุณาคำนวณใหม่หลังแก้เงื่อนไข</p>}
      {resultIsCurrent && <LimitsSummary result={result} />}
      {resultIsCurrent ? (
        <details ref={formulas} className="calc__advanced calc__engineering">
          <summary>ดูสเปกอุปกรณ์และสูตรการคำนวณ</summary>
          <div className="calc__engineering-content">
            <div className="calc__specs">
              <SpecCard
                option={inverterOption}
                rows={[
                  { label: "กำลังไฟฟ้า AC ขาออก", source: "DATASHEET", value: `${inv.ratedAcKw} kW` },
                  { label: "กำลัง PV สูงสุดที่แนะนำ", source: wt.maxModules === null ? "MISSING" : wt.maxModules.basis === "MAX_DC_POWER" ? inv.maxDcPowerSource : "DATASHEET", value: wt.maxModules === null ? "Datasheet ไม่ระบุขีดจำกัดกำลัง PV" : `${wt.maxModules.limitWp.toLocaleString("en-US")} Wp` },
                  { label: "แรงดันขาเข้าสูงสุด", source: "DATASHEET", value: `${inv.maxDcVoltageV} Vdc` },
                  { label: "แรงดันเริ่มทำงาน", source: inv.startupVoltageSource, value: inv.startupVoltageV === null ? "—" : `${inv.startupVoltageV} V` },
                  { label: "ช่วงแรงดัน MPPT", source: "DATASHEET", value: wt.trackers.map((tracker) => `#${tracker.trackerIndex} ${tracker.mpptMinV}–${tracker.mpptMaxV} V`).join(" · ") },
                  { label: "กระแสขาเข้าสูงสุด/MPPT", source: "DATASHEET", value: wt.trackers.map((tracker) => `#${tracker.trackerIndex} ${tracker.maxOperatingCurrentA} A`).join(" · ") },
                  { label: "Isc สูงสุด/MPPT", source: "DATASHEET", value: wt.trackers.map((tracker) => `#${tracker.trackerIndex} ${tracker.maxShortCircuitCurrentA} A`).join(" · ") },
                  { label: "จำนวน MPPT / input สูงสุด", source: "DATASHEET", value: `${inv.trackerCount} MPPT · ${wt.trackers.map((tracker) => `#${tracker.trackerIndex} ${tracker.inputCount}`).join(" · ")}` },
                ]}
                title={`${result.equipment.inverter.manufacturer} ${result.equipment.inverter.model}`}
              />
              <SpecCard
                option={pvOption}
                rows={[
                  { label: "กำลังไฟฟ้าสูงสุดต่อแผง (Pmax)", source: "DATASHEET", value: `${pv.pmaxWp} Wp` },
                  { label: "Open Circuit Voltage (Voc)", source: "DATASHEET", value: `${pv.vocV} V` },
                  { label: "กระแสลัดวงจร (Isc)", source: "DATASHEET", value: `${pv.iscA} A` },
                  { label: "กระแสที่กำลังสูงสุด (Imp)", source: "DATASHEET", value: `${pv.impA} A` },
                  { label: "แรงดันที่กำลังสูงสุด (Vmp)", source: "DATASHEET", value: `${pv.vmpV} V` },
                  { label: "Temp. coefficient of Voc", source: pv.betaVocInputSource, value: pv.betaVocPerC === null ? "—" : `${(pv.betaVocPerC * 100).toFixed(3)} %/°C` },
                  { label: "βVmp (ใช้ตรวจ Vmp ตามอุณหภูมิ)", source: pv.betaVmpInputSource, value: pv.betaVmpPerC === null ? "—" : `${(pv.betaVmpPerC * 100).toFixed(3)} %/°C` },
                  ...(design
                    ? [
                        { label: design.source === "USER_OVERRIDE" ? "Rear-side design case" : "Approved rear-gain case", source: design.source, value: design.source === "USER_OVERRIDE" ? `${design.rearGainPercent.toFixed(0)}% · ผู้ใช้กรอก` : `${design.rearGainPercent.toFixed(0)}% · Datasheet หน้า ${design.sourcePage}` },
                        { label: "Pmax / Isc / Imp ที่ใช้ตรวจ", source: design.source, value: `${design.pmaxWp} W · ${design.iscA} A · ${design.impA} A` },
                      ]
                    : []),
                ]}
                title={`${result.equipment.pvModule.manufacturer} ${result.equipment.pvModule.model}`}
              />
            </div>

            <div className="calc__steps">
              <Step number={1} title="จำนวนแผงรวมตามกำลัง PV ที่ผู้ผลิตระบุ">
                {wt.maxModules ? (
                  <div className="formula">
                    <p>
                      กำลัง PV สูงสุดที่แนะนำ ÷ กำลังแผงที่ใช้ในการออกแบบ
                    </p>
                    <p>
                      {wt.maxModules.limitWp.toLocaleString("en-US")} ÷ {wt.maxModules.modulePowerWp} = {(wt.maxModules.limitWp / wt.maxModules.modulePowerWp).toFixed(1)}
                    </p>
                    <strong>{wt.maxModules.modules} แผง</strong>
                  </div>
                ) : (
                  <p className="calc__missing">Datasheet ไม่ระบุขีดจำกัดกำลัง PV จึงคำนวณข้อนี้ไม่ได้</p>
                )}
              </Step>

              <Step number={2} title="แรงดันตามอุณหภูมิ">
                <>
                  {wt.temperature.vmpHotV !== null ? (
                    <div className="formula">
                      <p><b>Vmp ร้อน</b> = Vmp × [1 + (βVmp% ÷ 100) × (T สูงสุด − 25)]</p>
                      <p>{calculationVmpV} × [1 + ({((pv.betaVmpPerC ?? 0) * 100).toFixed(3)} ÷ 100) × ({result.assumptions.tcellMaxC} − 25)]</p>
                      <strong>{wt.temperature.vmpHotV} V</strong>
                    </div>
                  ) : (
                    <p className="calc__missing">ไม่พบ βVmp ที่ตรวจสอบแล้ว จึงยังคำนวณ Vmp ร้อนไม่ได้</p>
                  )}
                  {wt.temperature.vocColdV !== null ? (
                    <div className="formula">
                      <p><b>Voc เย็น</b> = Voc × [1 + (βVoc% ÷ 100) × (T ต่ำสุด − 25)]</p>
                      <p>{calculationVocV} × [1 + ({((pv.betaVocPerC ?? 0) * 100).toFixed(3)} ÷ 100) × ({result.assumptions.tcellMinC} − 25)]</p>
                      <strong>{wt.temperature.vocColdV} V</strong>
                    </div>
                  ) : (
                    <p className="calc__missing">ไม่พบ βVoc ใน Datasheet จึงยังคำนวณ Voc เย็นไม่ได้</p>
                  )}
                  {wt.temperature.vmpColdV !== null ? (
                    <div className="formula">
                      <p><b>Vmp เย็น</b> = Vmp × [1 + (βVmp% ÷ 100) × (T ต่ำสุด − 25)]</p>
                      <p>{calculationVmpV} × [1 + ({((pv.betaVmpPerC ?? 0) * 100).toFixed(3)} ÷ 100) × ({result.assumptions.tcellMinC} − 25)]</p>
                      <strong>{wt.temperature.vmpColdV} V</strong>
                    </div>
                  ) : (
                    <p className="calc__missing">ไม่พบ βVmp ที่ตรวจสอบแล้ว จึงยังคำนวณ Vmp เย็นไม่ได้</p>
                  )}
                </>
              </Step>

              <Step number={3} title="จำนวนแผงต่ออนุกรม / สตริง">
                <div className="tracker-checks">
                    {trackerSeriesGroups.map((trackers) => {
                      const tracker = trackers[0];
                      const range = tracker.seriesRange;
                      const isComplete = range.minModules !== null && range.maxModules !== null;
                      const isValid =
                        range.minModules !== null &&
                        range.maxModules !== null &&
                        range.minModules <= range.maxModules;
                      return (
                        <section className="tracker-check" key={trackers.map(({ trackerIndex }) => trackerIndex).join("-")}>
                          <h4>{trackers.map(({ trackerIndex }) => `MPPT ${trackerIndex}`).join(" / ")}</h4>
                          <div className="formula">
                            <p><b>มากสุดจาก Voc</b> = Vdc สูงสุด ÷ Voc เย็น</p>
                            <p>{range.maxModulesByColdVoc === null ? "คำนวณไม่ได้: ไม่พบ βVoc" : `${range.voltageCeilingV} ÷ ${wt.temperature.vocColdV} = ${range.maxModulesByColdVoc}`}</p>
                            <p><b>มากสุดจาก Vmp</b> = MPPT max ÷ Vmp เย็น</p>
                            <p>{range.maxModulesByColdVmp === null ? "คำนวณไม่ได้: ไม่พบ βVmp" : `${tracker.mpptMaxV} ÷ ${wt.temperature.vmpColdV} = ${range.maxModulesByColdVmp}`}</p>
                            <strong>{range.maxModules === null ? "ยังสรุปจำนวนสูงสุดไม่ได้" : `จำนวนแผงต่อสตริง มากสุด ไม่เกิน ${range.maxModules} แผง`}</strong>
                          </div>
                          <div className="formula">
                            <p><b>น้อยสุดจากช่วง MPPT</b> = MPPT min ÷ Vmp ร้อน</p>
                            <p>{range.minModulesByMppt === null ? "คำนวณไม่ได้: ไม่พบ βVmp" : `${tracker.mpptMinV} ÷ ${wt.temperature.vmpHotV} = ${range.minModulesByMppt}`}</p>
                            <p><b>น้อยสุดจากแรงดันเริ่มทำงาน</b> = Startup voltage ÷ Vmp ร้อน</p>
                            <p>{range.minModulesByStartup === null ? "คำนวณไม่ได้: ไม่พบ βVmp หรือ Startup voltage" : `${inv.startupVoltageV} ÷ ${wt.temperature.vmpHotV} = ${range.minModulesByStartup}`}</p>
                            <strong>{range.minModules === null ? "ยังสรุปจำนวนต่ำสุดไม่ได้" : `จำนวนแผงต่อสตริง น้อยสุด ${range.minModules} แผง`} {isComplete ? <Pass ok={isValid} /> : null}</strong>
                          </div>
                          <p className="calc__answer">
                            {!isComplete
                              ? `ข้อมูลอุณหภูมิยังไม่ครบ จึงยังไม่สร้างช่วงแนะนำ`
                              : isValid
                              ? `${range.minModules}–${range.maxModules} แผงต่อสตริง`
                              : `ไม่มีจำนวนแผงที่ผ่านทุกขอบเขต`}
                          </p>
                        </section>
                      );
                    })}
                  </div>
              </Step>

              <Step number={4} title="จำนวนสตริงต่อ MPPT">
                <div className="tracker-checks">
                  {wt.trackers.map((tracker) => {
                    const passingRows = tracker.stringRows.filter((row) => row.pass);
                    const maxPassingStrings = passingRows.at(-1)?.strings ?? 0;
                    return (
                      <section className="tracker-check" key={tracker.trackerIndex}>
                        <h4>MPPT {tracker.trackerIndex} · {tracker.inputCount} physical input</h4>
                        <ul className="calc__rows">
                          {tracker.stringRows.map((row) => (
                            <li key={row.strings}>
                              <Pass ok={row.pass} />
                              <span>
                                <strong>{row.strings} สตริง:</strong>{" "}
                                Imp รวม {row.operatingA} A {row.operatingPass ? "≤" : ">"} {tracker.maxOperatingCurrentA} A ·{" "}
                                Isc รวม {row.shortCircuitA} A {row.shortCircuitPass ? "≤" : ">"} {tracker.maxShortCircuitCurrentA} A
                              </span>
                            </li>
                          ))}
                        </ul>
                        <p className="calc__answer">ต่อได้สูงสุด {maxPassingStrings} สตริงบน MPPT {tracker.trackerIndex}</p>
                      </section>
                    );
                  })}
                </div>
              </Step>

            </div>
          </div>
        </details>
      ) : null}

      {resultMatchesSelection ? (
        <details className="calc__advanced">
          <summary>ปรับเงื่อนไขการคำนวณ</summary>
          <form
            onChange={() => { editVersion.current += 1; setAssumptionsDirty(true); }}
            onSubmit={(event) => {
              event.preventDefault();
              void calculate();
            }}
          >
            <div className="field-row">
              <div className="field-group">
                <label htmlFor="tcell-min">อุณหภูมิเซลล์ต่ำสุด</label>
                <div className="unit-input">
                  <input id="tcell-min" max={40} min={-60} onChange={(event) => setTcellMinC(event.target.valueAsNumber)} required type="number" value={tcellMinC} />
                  <span>°C</span>
                </div>
              </div>
              <div className="field-group">
                <label htmlFor="tcell-max">อุณหภูมิเซลล์สูงสุด</label>
                <div className="unit-input">
                  <input id="tcell-max" max={100} min={25} onChange={(event) => setTcellMaxC(event.target.valueAsNumber)} required type="number" value={tcellMaxC} />
                  <span>°C</span>
                </div>
              </div>
            </div>
            <div className="field-row">
              <div className="field-group">
                <label htmlFor="target-power">กำลัง DC ที่ต้องการ</label>
                <div className="unit-input">
                  <input id="target-power" max={10000} min={0.1} onChange={(event) => setTargetDcPowerKw(event.target.valueAsNumber)} required step="0.1" type="number" value={targetDcPowerKw} />
                  <span>kWp</span>
                </div>
              </div>
              <div className="field-group">
                <label htmlFor="current-factor">ตัวคูณ Isc สำหรับออกแบบสาย/OCPD</label>
                <div className="unit-input">
                  <input id="current-factor" max={2} min={1.25} onChange={(event) => setCurrentSafetyFactor(event.target.valueAsNumber)} required step="0.01" type="number" value={currentSafetyFactor} />
                  <span>×</span>
                </div>
              </div>
            </div>
            {((wt.maxModules === null || inv.maxDcPowerSource === "USER_OVERRIDE") ||
              inv.startupVoltageSource !== "DATASHEET" ||
              pv.betaVocInputSource === "MISSING" || pv.betaVocInputSource === "USER_OVERRIDE" ||
              pv.betaVmpInputSource === "MISSING" || pv.betaVmpInputSource === "USER_OVERRIDE" ||
              (pv.isBifacial && design?.source !== "DATASHEET")) ? (
              <section className="override-panel" aria-labelledby="override-heading">
                <div className="override-panel__heading">
                  <div>
                    <h3 id="override-heading">ข้อมูลทดแทนเมื่อ Datasheet ไม่ครบ</h3>
                    <p>ใช้เฉพาะการคำนวณครั้งนี้ ระบบจะติดป้าย “ผู้ใช้กรอก” และไม่แก้ข้อมูลต้นทาง</p>
                  </div>
                  <AlertTriangle aria-hidden="true" size={22} />
                </div>

                <div className="field-row">
                  {(wt.maxModules === null || inv.maxDcPowerSource === "USER_OVERRIDE") ? (
                    <div className="field-group">
                      <label htmlFor="override-max-dc-power">กำลัง PV สูงสุดที่แนะนำ (ผู้ใช้กรอก)</label>
                      <div className="unit-input">
                        <input id="override-max-dc-power" min={0.1} onChange={(event) => setOverrideMaxDcPowerKw(event.target.value)} required step="0.1" type="number" value={overrideMaxDcPowerKw} />
                        <span>kWp</span>
                      </div>
                    </div>
                  ) : null}
                  {inv.startupVoltageSource !== "DATASHEET" ? (
                    <div className="field-group">
                      <label htmlFor="override-startup-voltage">Startup voltage ที่ใช้ตรวจ</label>
                      <div className="unit-input">
                        <input id="override-startup-voltage" max={2000} min={1} onChange={(event) => setOverrideStartupVoltageV(event.target.value)} required step="0.1" type="number" value={overrideStartupVoltageV} />
                        <span>V</span>
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="field-row">
                  {pv.betaVocInputSource === "MISSING" || pv.betaVocInputSource === "USER_OVERRIDE" ? (
                    <div className="field-group">
                      <label htmlFor="override-beta-voc">βVoc ที่ใช้ตรวจ</label>
                      <div className="unit-input">
                        <input id="override-beta-voc" max={-0.001} min={-5} onChange={(event) => setOverrideBetaVocPercent(event.target.value)} required step="0.001" type="number" value={overrideBetaVocPercent} />
                        <span>%/°C</span>
                      </div>
                    </div>
                  ) : null}
                  {pv.betaVmpInputSource === "MISSING" || pv.betaVmpInputSource === "USER_OVERRIDE" ? (
                    <div className="field-group">
                      <label htmlFor="override-beta-vmp">βVmp ที่ใช้ตรวจ</label>
                      <div className="unit-input">
                        <input id="override-beta-vmp" max={-0.001} min={-5} onChange={(event) => setOverrideBetaVmpPercent(event.target.value)} required step="0.001" type="number" value={overrideBetaVmpPercent} />
                        <span>%/°C</span>
                      </div>
                    </div>
                  ) : null}
                </div>

                {pv.isBifacial && design?.source !== "DATASHEET" ? (
                  <fieldset className="bifacial-override">
                    <legend>วิธีคิดแผง Bifacial</legend>
                    <p>ค่าเริ่มต้นใช้ Front-side only ตาม System override หากมีเอกสารออกแบบที่ตรวจสอบได้จึงค่อยแทนด้วย Rear-side design case</p>
                    <label className="override-choice">
                      <input checked={bifacialMode === ""} name="bifacial-mode" onChange={() => setBifacialMode("")} type="radio" />
                      <span><strong>System override · Front-side only</strong><small>ค่าเริ่มต้น ใช้ Pmax, Voc, Vmp, Isc และ Imp หน้าแผง โดยไม่รวมผลจากด้านหลัง</small></span>
                    </label>
                    <label className="override-choice">
                      <input checked={bifacialMode === "USER_DESIGN_CASE"} name="bifacial-mode" onChange={() => setBifacialMode("USER_DESIGN_CASE")} type="radio" />
                      <span><strong>กรอก Rear-side design case</strong><small>ใช้ค่าจากเอกสารออกแบบหรือ Manufacturer gain table ที่ผู้ใช้รับผิดชอบ</small></span>
                    </label>

                    {bifacialMode === "USER_DESIGN_CASE" ? (
                      <div className="bifacial-override__values">
                        {[
                          ["rear-gain", "Rear gain", rearGainPercent, setRearGainPercent, "%", 0.1, 100],
                          ["rear-pmax", "Pmax design", rearPmaxWp, setRearPmaxWp, "W", 1, 10000],
                          ["rear-voc", "Voc design", rearVocV, setRearVocV, "V", 0.01, 2000],
                          ["rear-vmp", "Vmp design", rearVmpV, setRearVmpV, "V", 0.01, 2000],
                          ["rear-isc", "Isc design", rearIscA, setRearIscA, "A", 0.01, 100],
                          ["rear-imp", "Imp design", rearImpA, setRearImpA, "A", 0.01, 100],
                        ].map(([id, label, value, setter, unit, step, max]) => (
                          <div className="field-group" key={String(id)}>
                            <label htmlFor={String(id)}>{String(label)}</label>
                            <div className="unit-input">
                              <input id={String(id)} max={Number(max)} min={Number(step)} onChange={(event) => (setter as (next: string) => void)(event.target.value)} required step={Number(step)} type="number" value={String(value)} />
                              <span>{String(unit)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </fieldset>
                ) : null}
              </section>
            ) : null}
            <button className="button button--ink" disabled={isLoading} type="submit">
              คำนวณใหม่
            </button>
          </form>
        </details>
      ) : null}

      {resultIsCurrent ? (
        <section className="calc__steps calc__layouts" aria-labelledby="layout-heading">
          <h2 id="layout-heading">เลือกแบบการต่อ</h2>
          <div className="choice-bar" role="group" aria-label="วิธีออกแบบ">
            <button aria-pressed={!custom} onClick={() => setCustom(false)}>แบบแนะนำ ({result.candidates.length})</button>
            <button aria-pressed={custom} onClick={() => setCustom(true)}>ออกแบบเอง Custom</button>
          </div>
          {cartError && <p role="alert">{cartError}</p>}
          <div hidden={custom}>
            <Step
              number={1}
              title={`รูปแบบการต่อที่เหมาะสม (DC/AC ${MIN_RECOMMENDED_DC_AC_RATIO.toFixed(2)}–${MAX_RECOMMENDED_DC_AC_RATIO.toFixed(2)})`}
            >
              {result.candidates.length ? (
                <div className="layout-list">
                  {result.candidates.map((candidate) => (
                    <article className="layout-card" key={candidate.id}>
                      <header>
                        <strong>
                          แบบที่ {candidate.rank} · {(candidate.totalDcPowerWp / 1000).toFixed(2)} kWp · {candidate.totalModules} แผง
                        </strong>
                        <span>
                          {canSelectCandidate(result, candidate) && !assumptionsDirty ? "✓ ผ่านเบื้องต้น · " : ""}DC/AC {candidate.designDcAcRatio.toFixed(2)}
                          {candidate.designTotalDcPowerWp !== candidate.totalDcPowerWp
                            ? ` · กำลังออกแบบ ${(candidate.designTotalDcPowerWp / 1000).toFixed(2)} kW`
                            : ""}
                        </span>
                      </header>
                      <ConnectionLayout candidate={candidate} />
                      <CandidateMetrics candidate={candidate} />
                      <div className="candidate-actions">
                        <button className="button button--outline" aria-haspopup="dialog" onClick={() => setDetail(candidate)}>ดูรายละเอียดการคำนวณ</button>
                        {!assumptionsDirty && canSelectCandidate(result, candidate) ? (
                          <button type="button" className="button button--sun" id={`add-${candidate.id}`} onClick={() => addDesign({ kind: "recommended", candidateId: candidate.id })}>เพิ่มลงตะกร้า</button>
                        ) : <p>ยังเลือกสั่งซื้อไม่ได้: {assumptionsDirty ? "ต้องคำนวณใหม่" : "ผลตรวจยังไม่ผ่านหรือข้อมูลไม่ครบ"}</p>}
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="calc__missing">
                  <p>
                    {result.blockingReasons.length
                      ? "ระบบไม่สร้างชุดแนะนำจนกว่าข้อมูลสำคัญจะครบและผ่านการตรวจสอบ"
                      : `ไม่พบรูปแบบการต่อที่ผ่านเงื่อนไขและมี DC/AC อยู่ในช่วง ${MIN_RECOMMENDED_DC_AC_RATIO.toFixed(2)}–${MAX_RECOMMENDED_DC_AC_RATIO.toFixed(2)} ลองเปลี่ยนรุ่นหรือปรับเงื่อนไขด้านบน`}
                  </p>
                  {result.blockingReasons.length ? (
                    <ul>
                      {result.blockingReasons.map((reason) => <li key={reason}>{reason}</li>)}
                    </ul>
                  ) : null}
                </div>
              )}
            </Step>
          </div>
          <div hidden={!custom}>
            <Step number={2} title="ออกแบบการต่อแบบ Custom">
              <CustomConnectionDesigner
                key={result.calculationId}
                result={result}
                initialLayout={saved?.result === result ? saved.custom : undefined}
                onAdd={assumptionsDirty ? undefined : (layout) => addDesign({ kind: "custom", layout })}
              />
            </Step>
          </div>
        </section>
      ) : null}

      {detail && <EngineeringDrawer candidate={detail} onDismiss={() => setDetail(null)} onFormula={() => {
        setDetail(null);
        if (formulas.current) {
          formulas.current.open = true;
          formulas.current.querySelector("summary")?.focus();
          formulas.current.scrollIntoView({ block: "start" });
        }
      }} />}

      {resultIsCurrent ? (
        <section className={`line-cta${canOrder ? "" : " line-cta--blocked"}`} id="order">
          <div>
            <p className="eyebrow">{canOrder ? "ขั้นตอนถัดไป" : "ต้องตรวจข้อมูลก่อน"}</p>
            <h2>{canOrder ? "ส่งชุดนี้ให้ทีมวิศวกรตรวจทาน" : "ยังไม่เปิดการสั่งซื้อชุดนี้"}</h2>
            <p>
              {canOrder
                ? hasUserOverrides
                  ? "ผลผ่านกฎเบื้องต้นโดยมีค่าที่ผู้ใช้กรอก ทีมงานต้องตรวจเอกสารอ้างอิงและยืนยันค่าทดแทนก่อนเสนอราคา"
                  : "ผลผ่านกฎเบื้องต้นจากข้อมูลที่ verified แล้ว ทีมงานจะตรวจแบบและ Datasheet ซ้ำก่อนเสนอราคา"
                : "กรุณาแก้ข้อมูลที่ระบบแจ้งให้ครบก่อน ระบบจะไม่ใช้ผลที่ยังไม่ยืนยันเพื่อสั่งซื้อ"}
            </p>
          </div>
          {lineOaUrl && canOrder ? (
            <a className="button button--sun" href={lineOaUrl} rel="noopener noreferrer" target="_blank">
              ส่งให้ทีมวิศวกรตรวจทาน
              <ChevronRight size={18} aria-hidden="true" />
            </a>
          ) : null}
        </section>
      ) : <div id="order" />}

      <p className="calc__disclaimer">
        ผลคำนวณเบื้องต้นสำหรับฝั่ง DC เท่านั้น ไม่ใช่แบบรับรองวิศวกรรม ควรให้วิศวกรและคู่มือผู้ผลิตตรวจทานก่อนติดตั้ง
      </p>
    </div>
  );
}
