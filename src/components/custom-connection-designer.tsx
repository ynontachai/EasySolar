"use client";

import { useState } from "react";
import { AlertTriangle, Check, Minus, Plus, X } from "lucide-react";
import {
  createDefaultCustomLayout,
  evaluateCustomLayout,
  getMaxUsableStrings,
  type CustomCheckStatus,
  type CustomLayoutEvaluation,
  type CustomTrackerLayout,
} from "@/domain/sizing/custom-layout";
import {
  MAX_RECOMMENDED_DC_AC_RATIO,
  MAX_SERIES_MODULES,
  MIN_RECOMMENDED_DC_AC_RATIO,
} from "@/domain/sizing/constants";
import type { SizingResult } from "@/domain/sizing/types";

function statusLabel(status: CustomCheckStatus) {
  return status === "PASS" ? "ผ่าน" : status === "FAIL" ? "ไม่ผ่าน" : "ข้อมูลไม่ครบ";
}

function CheckStatus({ compact = false, status }: { compact?: boolean; status: CustomCheckStatus }) {
  const label = statusLabel(status);
  return (
    <span
      aria-label={label}
      className={`custom-check__status custom-check__status--${status.toLowerCase()}${compact ? " custom-check__status--compact" : ""}`}
    >
      {status === "PASS" ? (
        <Check aria-hidden="true" size={16} />
      ) : status === "FAIL" ? (
        <X aria-hidden="true" size={16} />
      ) : (
        <AlertTriangle aria-hidden="true" size={16} />
      )}
      {compact ? null : <span>{label}</span>}
    </span>
  );
}

function MetricRow({
  label,
  limit,
  status,
  value,
}: {
  label: string;
  limit: string;
  status: CustomCheckStatus;
  value: string;
}) {
  return (
    <li className={`custom-check__metric custom-check__metric--${status.toLowerCase()}`}>
      <span className="custom-check__metric-label">{label}</span>
      <div className="custom-check__metric-result">
        <strong>{value}</strong>
        <span>{limit}</span>
      </div>
      <CheckStatus compact status={status} />
    </li>
  );
}

function InfoMetricRow({
  label,
  limit,
  value,
}: {
  label: string;
  limit: string;
  value: string;
}) {
  return (
    <li className="custom-check__metric custom-check__metric--info">
      <span className="custom-check__metric-label">{label}</span>
      <div className="custom-check__metric-result">
        <strong>{value}</strong>
        <span>{limit}</span>
      </div>
    </li>
  );
}

function resultLabel(status: CustomCheckStatus) {
  if (status === "PASS") return "แบบ Custom ผ่านเงื่อนไขที่ระบบตรวจ";
  if (status === "FAIL") return "แบบ Custom ยังไม่ผ่านเงื่อนไข";
  return "ยังตรวจแบบ Custom ได้ไม่ครบ";
}

export function CustomConnectionDesigner({ result, initialLayout, onAdd }: { result: SizingResult; initialLayout?: CustomTrackerLayout[]; onAdd?: (layout: CustomTrackerLayout[]) => void }) {
  const [layout, setLayout] = useState<CustomTrackerLayout[]>(() =>
    initialLayout ?? createDefaultCustomLayout(result),
  );
  const [evaluation, setEvaluation] = useState<CustomLayoutEvaluation | null>(() => initialLayout ? evaluateCustomLayout(result, initialLayout) : null);

  function updateSeriesModules(trackerIndex: number, stringIndex: number, nextValue: number) {
    const normalized = Number.isFinite(nextValue)
      ? Math.min(MAX_SERIES_MODULES, Math.max(0, Math.trunc(nextValue)))
      : 0;
    setLayout((current) => current.map((tracker) =>
      tracker.trackerIndex === trackerIndex
        ? {
            ...tracker,
            seriesModules: tracker.seriesModules.map((modules, index) =>
              index === stringIndex ? normalized : modules,
            ),
          }
        : tracker,
    ));
    setEvaluation(null);
  }

  return (
    <div className="custom-layout">
      <p className="custom-layout__intro">
        กำหนดจำนวนแผงในแต่ละ String ได้เอง ระบบแสดงเฉพาะจำนวน String ที่ผ่านข้อจำกัดกระแสของ MPPT ตามรายละเอียด “จำนวนสตริงต่อ MPPT”
      </p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          setEvaluation(evaluateCustomLayout(result, layout));
        }}
      >
        <div className="connection-layout custom-layout__connections">
          {layout.map((trackerLayout) => {
            const activeStrings = trackerLayout.seriesModules.filter((modules) => modules > 0).length;
            const tracker = result.walkthrough.trackers.find(
              (item) => item.trackerIndex === trackerLayout.trackerIndex,
            );
            const maxUsableStrings = tracker ? getMaxUsableStrings(tracker) : 0;
            return (
              <section className="connection-mppt" key={trackerLayout.trackerIndex}>
                <div className="connection-mppt__strings">
                  {maxUsableStrings === 0 ? (
                    <p className="custom-string__unavailable">
                      MPPT นี้ไม่มีจำนวน String ที่ผ่านข้อจำกัดกระแส
                    </p>
                  ) : null}
                  {trackerLayout.seriesModules.map((seriesModules, stringIndex) => (
                    <div className="connection-string custom-string" key={stringIndex}>
                      <span>String {stringIndex + 1}</span>
                      <div
                        aria-label={seriesModules > 0 ? `${seriesModules} แผงต่ออนุกรม` : "ยังไม่ใช้ String นี้"}
                        className="connection-string__modules"
                        role="img"
                      >
                        {Array.from({ length: seriesModules }, (_, moduleIndex) => (
                          <i aria-hidden="true" key={moduleIndex} />
                        ))}
                        {seriesModules === 0 ? <small>ยังไม่ใช้</small> : null}
                      </div>
                      <div className="custom-string__control">
                        <button
                          aria-label={`ลดจำนวนแผง MPPT ${trackerLayout.trackerIndex} String ${stringIndex + 1}`}
                          disabled={seriesModules === 0}
                          onClick={() => updateSeriesModules(trackerLayout.trackerIndex, stringIndex, seriesModules - 1)}
                          type="button"
                        >
                          <Minus aria-hidden="true" size={16} />
                        </button>
                        <label>
                          <span className="sr-only">
                            จำนวนแผง MPPT {trackerLayout.trackerIndex} String {stringIndex + 1}
                          </span>
                          <input
                            aria-label={`จำนวนแผง MPPT ${trackerLayout.trackerIndex} String ${stringIndex + 1}`}
                            inputMode="numeric"
                            max={MAX_SERIES_MODULES}
                            min={0}
                            onChange={(event) => updateSeriesModules(
                              trackerLayout.trackerIndex,
                              stringIndex,
                              event.currentTarget.valueAsNumber,
                            )}
                            type="number"
                            value={seriesModules}
                          />
                        </label>
                        <button
                          aria-label={`เพิ่มจำนวนแผง MPPT ${trackerLayout.trackerIndex} String ${stringIndex + 1}`}
                          disabled={seriesModules === MAX_SERIES_MODULES}
                          onClick={() => updateSeriesModules(trackerLayout.trackerIndex, stringIndex, seriesModules + 1)}
                          type="button"
                        >
                          <Plus aria-hidden="true" size={16} />
                        </button>
                        <strong>แผง</strong>
                      </div>
                    </div>
                  ))}
                </div>
                <div aria-hidden="true" className="connection-mppt__wire" />
                <div className="connection-mppt__target">
                  <small>INVERTER</small>
                  <strong>MPPT {trackerLayout.trackerIndex}</strong>
                  <span>{activeStrings} / {maxUsableStrings} String ใช้ได้</span>
                  {tracker ? <small>{tracker.inputCount} physical input</small> : null}
                </div>
              </section>
            );
          })}
        </div>

        <button className="button button--ink custom-layout__check-button" type="submit">
          ตรวจสอบแบบ Custom
        </button>
      </form>

      {evaluation ? (
        <section aria-live="polite" className="custom-check" aria-labelledby="custom-check-heading">
          <header>
            <div>
              <span className="custom-check__eyebrow">ผลการประเมินทางวิศวกรรม</span>
              <h4 id="custom-check-heading">ผลตรวจสอบแบบ Custom</h4>
              <p>{resultLabel(evaluation.overallStatus)}</p>
            </div>
            <CheckStatus status={evaluation.overallStatus} />
          </header>

          <ul className="custom-check__metrics custom-check__metrics--summary">
            <MetricRow
              label="ความครบถ้วนของข้อมูล"
              limit={evaluation.blockingReasons.length
                ? evaluation.blockingReasons.join(" · ")
                : "Datasheet ผ่านการตรวจสอบ"}
              status={evaluation.dataStatus}
              value={evaluation.dataStatus === "PASS" ? "พร้อมตรวจ" : "ข้อมูลไม่ครบ"}
            />
            <InfoMetricRow
              label="DC / AC"
              limit={`ช่วงแนะนำ ${MIN_RECOMMENDED_DC_AC_RATIO.toFixed(2)}–${MAX_RECOMMENDED_DC_AC_RATIO.toFixed(2)}`}
              value={evaluation.dcAcRatio.toFixed(2)}
            />
            <MetricRow
              label="กำลังไฟฟ้ารวมเทียบกำลัง PV สูงสุดที่แนะนำ"
              limit={evaluation.effectivePvPowerWp === null ? "Datasheet ไม่ระบุขีดจำกัดกำลัง PV" : `≤ ${(evaluation.effectivePvPowerWp / 1000).toFixed(2)} kW`}
              status={evaluation.powerStatus}
              value={`${(evaluation.totalDesignDcPowerWp / 1000).toFixed(2)} kW`}
            />
            <MetricRow
              label="จำนวนแผงรวม"
              limit={evaluation.maxModules === null ? "ยังสรุปจำนวนสูงสุดไม่ได้" : `≤ ${evaluation.maxModules} แผง`}
              status={evaluation.moduleCountStatus}
              value={`${evaluation.totalModules} แผง`}
            />
          </ul>

          <div className="custom-check__trackers">
            {evaluation.trackers.map((tracker) => (
              <section key={tracker.trackerIndex}>
                <div className="custom-check__tracker-heading">
                  <div>
                    <span>ช่องรับอินเวอร์เตอร์</span>
                    <h5>MPPT {tracker.trackerIndex}</h5>
                  </div>
                  <p><strong>{tracker.activeStrings}</strong> / {tracker.maxUsableStrings} String ใช้งาน</p>
                </div>
                <ul className="custom-check__metrics">
                  <MetricRow
                    label="จำนวน String ที่ใช้งาน"
                    limit={`สูงสุด ${tracker.maxUsableStrings} String จาก ${tracker.inputCount} physical input`}
                    status={tracker.topologyStatus}
                    value={`${tracker.activeStrings} String`}
                  />
                  {tracker.maxUsableStrings > 1 ? (
                    <MetricRow
                      label="จำนวนแผงของ String ขนาน"
                      limit="ต้องเท่ากันบน MPPT เดียวกัน"
                      status={tracker.balancedStatus}
                      value={tracker.activeStrings > 1
                        ? `${tracker.strings.map((string) => string.seriesModules).join(" / ")} แผง`
                        : "1 String"}
                    />
                  ) : null}
                  <MetricRow
                    label="Imp รวม"
                    limit={`≤ ${tracker.maxOperatingCurrentA} A`}
                    status={tracker.operatingStatus}
                    value={`${tracker.operatingA} A`}
                  />
                  <MetricRow
                    label="Isc รวมสำหรับตรวจ MPPT"
                    limit={`≤ ${tracker.maxShortCircuitCurrentA} A`}
                    status={tracker.shortCircuitStatus}
                    value={`${tracker.shortCircuitA} A`}
                  />
                </ul>

                {tracker.strings.map((string) => (
                  <div className="custom-check__string" key={string.stringIndex}>
                    <div className="custom-check__string-heading">
                      <span>รายละเอียดการต่ออนุกรม</span>
                      <h6>String {string.stringIndex}</h6>
                    </div>
                    <ul className="custom-check__metrics">
                      <MetricRow
                        label="จำนวนแผงต่อสตริง"
                        limit={tracker.seriesMinModules === null || tracker.seriesMaxModules === null
                          ? "ยังสรุปช่วงจำนวนแผงไม่ได้"
                          : `${tracker.seriesMinModules}–${tracker.seriesMaxModules} แผง`}
                        status={string.seriesStatus}
                        value={`${string.seriesModules} แผง`}
                      />
                      <MetricRow
                        label="Voc สตริง (เย็น)"
                        limit={`≤ ${tracker.voltageCeilingV} V`}
                        status={string.vocStatus}
                        value={string.vocColdV === null ? "—" : `${string.vocColdV} V`}
                      />
                      <MetricRow
                        label="Vmp สตริง (ร้อน–เย็น)"
                        limit={`อยู่ในช่วง MPPT ${tracker.mpptMinV}–${tracker.mpptMaxV} V`}
                        status={string.vmpStatus}
                        value={string.vmpHotV === null || string.vmpColdV === null ? "—" : `${string.vmpHotV}–${string.vmpColdV} V`}
                      />
                    </ul>
                  </div>
                ))}
              </section>
            ))}
          </div>
          <div className="mock-checkout__candidate-action">
            {evaluation.overallStatus === "PASS" && !evaluation.blockingReasons.length && !result.blockingReasons.length && onAdd ? (
              <button type="button" className="button button--sun" id="add-custom" onClick={() => onAdd(layout)}>เพิ่มลงตะกร้า</button>
            ) : <p>ยังเลือกสั่งซื้อแบบ Custom ไม่ได้: ต้องตรวจผ่านและใช้ผลคำนวณล่าสุด</p>}
          </div>
        </section>
      ) : null}
    </div>
  );
}
