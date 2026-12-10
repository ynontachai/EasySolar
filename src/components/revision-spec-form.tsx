"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, Eye, FileText, LoaderCircle, Plus, Trash2 } from "lucide-react";
import {
  enterSpecAction,
  type ReviewActionState,
} from "@/app/admin/(protected)/equipment/review-actions";
import type { RevisionSpecTarget } from "@/lib/server/review-repository";

const initialState: ReviewActionState = { message: "", status: "idle" };
const MAX_TRACKERS = 12;

const pvCriticalFields = [
  { label: "βVoc (%/°C)", name: "betaVocPercentPerC" },
  { label: "Pmax (Wp)", name: "pmaxWp" },
  { label: "Voc (V)", name: "vocV" },
  { label: "Vmp (V)", name: "vmpV" },
  { label: "Isc (A)", name: "iscA" },
  { label: "Imp (A)", name: "impA" },
  { label: "Max system voltage (V)", name: "maxSystemVoltageV" },
];

const pvOptionalFields = [
  { label: "Bifaciality (0–1)", name: "bifacialityFactor" },
];

const pvTemperatureInputs = [
  { label: "γPmax (%/°C)", name: "gammaPmaxPercentPerC" },
  { label: "αIsc (%/°C)", name: "alphaIscPercentPerC" },
];

const inverterCriticalFields = [
  { label: "Rated AC (kW)", name: "ratedAcKw" },
  { label: "Max DC voltage (V)", name: "maxDcVoltageV" },
  { label: "Startup voltage (V)", name: "startupVoltageV" },
];

const inverterPowerFields = [
  { label: "Max recommended PV (Wp)", name: "maxRecommendedPvWp" },
  { label: "Max DC / PV input power (Wp)", name: "maxDcPowerWp" },
];

const trackerFields = [
  { label: "จำนวน input", name: "inputCount" },
  { label: "MPPT min V", name: "mpptMinV" },
  { label: "MPPT max V", name: "mpptMaxV" },
  { label: "Max operating current (A)", name: "maxOperatingCurrentA" },
  { label: "Max Isc (A)", name: "maxShortCircuitCurrentA" },
];

type Tracker = { id: number; values: Record<string, string> };

function ValueInput({
  defaultValue,
  label,
  name,
  required = false,
}: {
  defaultValue?: string;
  label: string;
  name: string;
  required?: boolean;
}) {
  return (
    <label>
      <span>{label}</span>
      <input defaultValue={defaultValue} inputMode="decimal" name={name} required={required} type="text" />
      {required ? <small className="spec-form__review-message">ต้องตรวจหรือกรอกค่านี้</small> : null}
    </label>
  );
}

// A value with the datasheet page it was read from. Each critical value must cite a page.
function ValueWithPage({
  defaultValue,
  label,
  name,
  onPreviewPage,
  required = false,
  values,
}: {
  defaultValue?: string;
  label: string;
  name: string;
  onPreviewPage: (reference: string) => void;
  required?: boolean;
  values: Record<string, string>;
}) {
  const pageValue = values[`sourcePages.${name}`];
  return (
    <div className="spec-form__row">
      <ValueInput defaultValue={defaultValue} label={label} name={name} required={required} />
      <PageReferenceInput
        defaultValue={pageValue}
        name={`sourcePages.${name}`}
        onPreviewPage={onPreviewPage}
        required={required}
      />
    </div>
  );
}

function PageReferenceInput({
  defaultValue,
  disabled = false,
  label = "หน้าอ้างอิง",
  name,
  onPreviewPage,
  required = false,
}: {
  defaultValue?: string;
  disabled?: boolean;
  label?: string;
  name: string;
  onPreviewPage: (reference: string) => void;
  required?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  return (
    <div className="spec-form__page-reference">
      <label htmlFor={inputId}><span>{label}</span></label>
      <span className="spec-form__page-control">
        <input
          defaultValue={defaultValue}
          disabled={disabled}
          id={inputId}
          maxLength={40}
          name={name}
          onFocus={(event) => onPreviewPage(event.currentTarget.value)}
          onChange={(event) => onPreviewPage(event.currentTarget.value)}
          ref={inputRef}
          required={required}
          type="text"
        />
        <button
          aria-label={`เปิด ${label} ใน PDF`}
          disabled={disabled}
          onClick={() => onPreviewPage(inputRef.current?.value ?? "")}
          title="เปิดหน้านี้ใน PDF"
          type="button"
        >
          <Eye size={16} aria-hidden="true" />
        </button>
      </span>
      {required ? <small className="spec-form__review-message">ต้องตรวจหรือกรอกหน้าอ้างอิง</small> : null}
    </div>
  );
}

export function RevisionSpecForm({ target }: { target: RevisionSpecTarget }) {
  const [state, action, isPending] = useActionState(enterSpecAction, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const [requiredReviewCount, setRequiredReviewCount] = useState(0);
  const isPv = target.category === "pv_module";
  const { values } = target;
  const [betaVmpSource, setBetaVmpSource] = useState(
    values.betaVmpSource ?? (values.betaVmpPercentPerC ? "datasheet" : "missing"),
  );
  const [inverterType, setInverterType] = useState(values.inverterType ?? "");
  const [batteryVoltageClass, setBatteryVoltageClass] = useState(
    values.batteryVoltageClass ?? "none",
  );
  const firstSourcePage = Object.entries(values).find(
    ([key, value]) => key.startsWith("sourcePages.") && /\d/.test(value),
  )?.[1];
  const [previewPage, setPreviewPage] = useState(() => firstSourcePage?.match(/\d+/)?.[0] ?? "1");
  const previewUrl = target.hasPdfPreview
    ? `/api/v1/admin/datasheets/revisions/${target.revisionId}/preview`
    : null;

  function showReferencePage(reference: string) {
    const page = reference.match(/\d+/)?.[0];
    if (page) setPreviewPage(page);
  }

  const initialTrackers = target.trackers.length
    ? target.trackers.map((tracker, index) => ({ id: index, values: tracker }))
    : [{ id: 0, values: {} }];
  const [trackers, setTrackers] = useState<Tracker[]>(initialTrackers);
  const nextTrackerId = useRef(initialTrackers.length);

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const refresh = () => setRequiredReviewCount(form.querySelectorAll(":required:invalid").length);
    refresh();
    form.addEventListener("input", refresh);
    form.addEventListener("change", refresh);
    return () => {
      form.removeEventListener("input", refresh);
      form.removeEventListener("change", refresh);
    };
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setRequiredReviewCount(formRef.current?.querySelectorAll(":required:invalid").length ?? 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [batteryVoltageClass, betaVmpSource, inverterType, trackers]);

  function addTracker() {
    const id = nextTrackerId.current++;
    setTrackers((current) => [...current, { id, values: {} }]);
  }

  function removeTracker(id: number) {
    setTrackers((current) => current.filter((tracker) => tracker.id !== id));
  }

  return (
    <form action={action} className="admin-sku-form spec-form" ref={formRef}>
      <input name="revisionId" type="hidden" value={target.revisionId} />
      <input name="category" type="hidden" value={target.category} />

      <div className="admin-sku-form__head">
        <div>
          <p className="eyebrow">{isPv ? "PV Module" : "Inverter"}</p>
          <h2>ค่าจาก Datasheet</h2>
          <p>
            กรอกค่าตาม Datasheet และระบุหน้าอ้างอิง กดไอคอนรูปตาเพื่อเปิด PDF ไปยังหน้าที่ต้องการตรวจ
          </p>
        </div>
      </div>

      <div
        className="spec-form__review-summary"
        data-status={requiredReviewCount > 0 ? "needs-review" : "ready"}
        role="status"
        aria-live="polite"
      >
        {requiredReviewCount > 0 ? <AlertTriangle size={18} aria-hidden="true" /> : <CheckCircle2 size={18} aria-hidden="true" />}
        <div>
          <strong>
            {requiredReviewCount > 0
              ? `พบ ${requiredReviewCount} จุดที่ต้องตรวจหรือกรอก`
              : "ข้อมูลบังคับครบแล้ว"}
          </strong>
          <span>
            {requiredReviewCount > 0
              ? "ช่องที่ต้องดำเนินการจะแสดงด้วยตัวอักษรและกรอบสีแดง"
              : "ตรวจเทียบค่ากับ Datasheet ก่อนบันทึกสเปก"}
          </span>
        </div>
      </div>

      <div className="spec-workspace">
        <div className="spec-workspace__editor">

      {isPv ? (
        <>
          <fieldset className="spec-form__section">
            <legend>ค่าหลัก (ต้องมีหน้าอ้างอิง)</legend>
            {pvCriticalFields.map((field) => (
              <ValueWithPage
                defaultValue={values[field.name]}
                key={field.name}
                label={`${field.label} *`}
                name={field.name}
                onPreviewPage={showReferencePage}
                required
                values={values}
              />
            ))}
          </fieldset>

          <fieldset className="spec-form__section">
            <legend>สัมประสิทธิ์อุณหภูมิของ Vmp</legend>
            <p className="spec-form__help">
              Datasheet ส่วนใหญ่มักไม่มี βVmp โดยตรง เลือกแหล่งค่าตามเอกสารจริง ห้ามนำ βVoc มาใช้แทน
            </p>
            <label>
              <span>แหล่งค่า βVmp *</span>
              <select
                name="betaVmpSource"
                onChange={(event) => setBetaVmpSource(event.target.value)}
                value={betaVmpSource}
              >
                <option value="datasheet">มีระบุใน Datasheet</option>
                <option value="derived">Derived จาก γPmax − αIsc</option>
                <option value="missing">ไม่พบ — ให้ระบบหยุดเฉพาะสูตรที่ต้องใช้</option>
              </select>
            </label>
            {pvTemperatureInputs.map((field) => (
              <ValueWithPage
                defaultValue={values[field.name]}
                key={field.name}
                label={field.label}
                name={field.name}
                onPreviewPage={showReferencePage}
                values={values}
              />
            ))}
            {betaVmpSource === "datasheet" ? (
              <ValueWithPage
                defaultValue={values.betaVmpPercentPerC}
                label="βVmp (%/°C) *"
                name="betaVmpPercentPerC"
                onPreviewPage={showReferencePage}
                required
                values={values}
              />
            ) : null}
            {betaVmpSource === "derived" ? (
              <label>
                <span>เหตุผลและวิธี derive *</span>
                <textarea
                  defaultValue={values.betaVmpDerivation}
                  maxLength={500}
                  name="betaVmpDerivation"
                  placeholder="เช่น Datasheet ไม่ระบุ βVmp จึงใช้ γPmax − αIsc สำหรับ preliminary sizing"
                  rows={3}
                />
                <small>ระบบคำนวณค่า βVmp ทางฝั่ง server และต้องให้ Super Admin อนุมัติก่อน Publish</small>
              </label>
            ) : null}
            {betaVmpSource === "missing" ? (
              <p className="spec-form__notice">ระบบจะยังเก็บ βVoc และแสดงผลส่วนที่ตรวจได้ แต่จะไม่สร้างช่วง String ที่ต้องใช้ βVmp</p>
            ) : null}
          </fieldset>

          <fieldset className="spec-form__section">
            <legend>ค่าเพิ่มเติม</legend>
            {pvOptionalFields.map((field) => (
              <ValueInput
                defaultValue={values[field.name]}
                key={field.name}
                label={field.label}
                name={field.name}
              />
            ))}
          </fieldset>
        </>
      ) : (
        <>
          <fieldset className="spec-form__section">
            <legend>ค่าหลัก (ต้องมีหน้าอ้างอิง)</legend>
            <label>
              <span>ประเภท *</span>
              <select
                name="inverterType"
                onChange={(event) => {
                  const nextType = event.target.value;
                  setInverterType(nextType);
                  if (nextType !== "hybrid") setBatteryVoltageClass("none");
                }}
                required
                value={inverterType}
              >
                <option value="">เลือกประเภท</option>
                <option value="string">String</option>
                <option value="hybrid">Hybrid</option>
                <option value="micro">Micro</option>
              </select>
              <small className="spec-form__review-message">ต้องตรวจหรือเลือกประเภท Inverter</small>
            </label>
            <div className="spec-form__row">
              <label>
                <span>จำนวน Phase *</span>
                <select defaultValue={values.phaseCount ?? ""} name="phaseCount" required>
                  <option value="">เลือกจำนวน Phase</option>
                  <option value="1">1 Phase</option>
                  <option value="3">3 Phase</option>
                </select>
                <small className="spec-form__review-message">ต้องตรวจหรือเลือกจำนวน Phase</small>
              </label>
              <PageReferenceInput
                defaultValue={values["sourcePages.phaseCount"]}
                label="หน้าอ้างอิง *"
                name="sourcePages.phaseCount"
                onPreviewPage={showReferencePage}
                required
              />
            </div>
            <div className="spec-form__row">
              <label>
                <span>แรงดันแบตเตอรี่ {inverterType === "hybrid" ? "*" : ""}</span>
                <select
                  name="batteryVoltageClass"
                  onChange={(event) => setBatteryVoltageClass(event.target.value)}
                  required={inverterType === "hybrid"}
                  value={batteryVoltageClass}
                >
                  <option value="none">
                    {inverterType === "hybrid" ? "เลือก LV หรือ HV" : "ไม่เกี่ยวข้อง"}
                  </option>
                  <option value="lv">LV · Low Voltage</option>
                  <option value="hv">HV · High Voltage</option>
                </select>
                {inverterType === "hybrid" ? (
                  <small className="spec-form__review-message">Hybrid ต้องระบุระดับแรงดันแบตเตอรี่</small>
                ) : null}
              </label>
              <PageReferenceInput
                defaultValue={values["sourcePages.batteryVoltageClass"]}
                disabled={inverterType !== "hybrid"}
                label={`หน้าอ้างอิง ${inverterType === "hybrid" ? "*" : ""}`}
                name="sourcePages.batteryVoltageClass"
                onPreviewPage={showReferencePage}
                required={inverterType === "hybrid"}
              />
            </div>
            {inverterCriticalFields.map((field) => (
              <ValueWithPage
                defaultValue={values[field.name]}
                key={field.name}
                label={`${field.label} *`}
                name={field.name}
                onPreviewPage={showReferencePage}
                required
                values={values}
              />
            ))}
          </fieldset>

          <fieldset className="spec-form__section">
            <legend>กำลัง PV ฝั่ง DC</legend>
            <p className="spec-form__help">
              กรอกตามคำที่ผู้ผลิตระบุ ต้องมีอย่างน้อยหนึ่งค่า และไม่ต้องสร้างค่าทดแทนเมื่อ Datasheet ไม่มี
            </p>
            {inverterPowerFields.map((field) => (
              <ValueWithPage
                defaultValue={values[field.name]}
                key={field.name}
                label={field.label}
                name={field.name}
                onPreviewPage={showReferencePage}
                values={values}
              />
            ))}
          </fieldset>

          <fieldset className="spec-form__section spec-form__section--wide">
            <legend>MPPT (1–{MAX_TRACKERS} ตัว)</legend>
            <div className="spec-form__pages">
              <PageReferenceInput
                defaultValue={values["sourcePages.mpptOperatingCurrent"] ?? values["sourcePages.mpptCurrent"]}
                label="หน้า MPPT operating current *"
                name="sourcePages.mpptOperatingCurrent"
                onPreviewPage={showReferencePage}
                required
              />
              <PageReferenceInput
                defaultValue={values["sourcePages.mpptShortCircuitCurrent"] ?? values["sourcePages.mpptCurrent"]}
                label="หน้า MPPT short-circuit current *"
                name="sourcePages.mpptShortCircuitCurrent"
                onPreviewPage={showReferencePage}
                required
              />
              <PageReferenceInput
                defaultValue={values["sourcePages.mpptRange"]}
                label="หน้า MPPT voltage range *"
                name="sourcePages.mpptRange"
                onPreviewPage={showReferencePage}
                required
              />
              <PageReferenceInput
                defaultValue={values["sourcePages.mpptTopology"] ?? values["sourcePages.mpptCurrent"]}
                label="หน้า MPPT / String input *"
                name="sourcePages.mpptTopology"
                onPreviewPage={showReferencePage}
                required
              />
            </div>

            {trackers.map((tracker, index) => (
              <div className="spec-form__tracker" key={tracker.id}>
                <div className="spec-form__tracker-head">
                  <strong>MPPT {index + 1}</strong>
                  {trackers.length > 1 ? (
                    <button
                      className="spec-form__remove"
                      onClick={() => removeTracker(tracker.id)}
                      type="button"
                    >
                      <Trash2 size={16} aria-hidden="true" /> ลบ MPPT {index + 1}
                    </button>
                  ) : null}
                </div>
                <div className="spec-form__tracker-grid">
                  {trackerFields.map((field) => (
                    <ValueInput
                      defaultValue={tracker.values[field.name]}
                      key={field.name}
                      label={`${field.label} *`}
                      name={field.name}
                      required
                    />
                  ))}
                </div>
              </div>
            ))}

            {trackers.length < MAX_TRACKERS ? (
              <button className="spec-form__add button button--outline" onClick={addTracker} type="button">
                <Plus size={16} aria-hidden="true" /> เพิ่ม MPPT
              </button>
            ) : null}
          </fieldset>
        </>
      )}

      <fieldset className="spec-form__section spec-form__section--wide">
        <legend>แหล่งข้อมูล</legend>
        <label>
          <span>ลิงก์ Datasheet ทางการ (https, ไม่บังคับ)</span>
          <input defaultValue={values.sourceUrl} maxLength={500} name="sourceUrl" type="url" />
        </label>
      </fieldset>

        </div>

        <aside className="spec-preview" aria-label="ตัวอย่าง PDF Datasheet">
          <details open>
            <summary>
              <span><FileText size={17} aria-hidden="true" /> PDF Datasheet</span>
              <span>หน้า {previewPage}</span>
            </summary>
            {previewUrl ? (
              <div className="spec-preview__body">
                <div className="spec-preview__toolbar">
                  <label>
                    <span>ไปที่หน้า</span>
                    <input
                      inputMode="numeric"
                      min="1"
                      onChange={(event) => {
                        if (/^\d+$/.test(event.target.value)) setPreviewPage(event.target.value);
                      }}
                      type="number"
                      value={previewPage}
                    />
                  </label>
                  <a href={`${previewUrl}#page=${previewPage}`} rel="noreferrer" target="_blank">
                    เปิดแท็บใหม่ <ExternalLink size={14} aria-hidden="true" />
                  </a>
                </div>
                <iframe
                  key={previewPage}
                  src={`${previewUrl}#page=${previewPage}&zoom=page-width`}
                  title={`PDF Datasheet ${target.exactModel} หน้า ${previewPage}`}
                />
              </div>
            ) : (
              <div className="spec-preview__empty" role="status">
                <FileText size={28} aria-hidden="true" />
                <strong>ยังแสดง PDF ไม่ได้</strong>
                <p>PDF preview จะพร้อมหลังไฟล์ผ่าน Malware scan</p>
                {values.sourceUrl ? (
                  <a href={values.sourceUrl} rel="noreferrer" target="_blank">
                    เปิด Datasheet ทางการ <ExternalLink size={14} aria-hidden="true" />
                  </a>
                ) : null}
              </div>
            )}
          </details>
        </aside>
      </div>

      <div className="admin-sku-form__actions">
        <p data-status={state.status} role={state.status === "error" ? "alert" : "status"}>
          {state.status === "success" ? <CheckCircle2 size={15} aria-hidden="true" /> : null}
          {isPending ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : null}
          {state.message}
        </p>
        <div className="spec-form__submit">
          <Link className="button button--outline" href="/admin/equipment">
            กลับไปคิว
          </Link>
          <button className="button button--sun" disabled={isPending} type="submit">
            บันทึกสเปก
          </button>
        </div>
      </div>
    </form>
  );
}
