"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { CheckCircle2, LoaderCircle, MoreHorizontal, RefreshCw, Trash2 } from "lucide-react";
import {
  reviewRevisionAction,
  type ReviewActionState,
} from "@/app/admin/(protected)/equipment/review-actions";
import {
  assetReviewStatus,
  revisionStateLabels as stateLabels,
} from "@/domain/catalog/review-workflow";
import type { ReviewQueueRow } from "@/lib/server/review-repository";

const initialState: ReviewActionState = { message: "", status: "idle" };

const fieldLabels: Record<string, string> = {
  alphaIscPercentPerC: "αIsc (%/°C)",
  batteryVoltageClass: "ระดับแรงดันแบตเตอรี่ LV/HV",
  betaVmpDerivation: "วิธี derive βVmp",
  betaVmpPercentPerC: "βVmp (%/°C)",
  betaVocPercentPerC: "βVoc (%/°C)",
  gammaPmaxPercentPerC: "γPmax (%/°C)",
  impA: "Imp",
  iscA: "Isc",
  mpptOperatingCurrent: "MPPT operating current",
  mpptRange: "MPPT voltage range",
  mpptShortCircuitCurrent: "MPPT short-circuit current",
  mpptTopology: "จำนวน MPPT / String input",
  maxDcVoltageV: "Max DC voltage",
  maxDcPowerWp: "Max DC power",
  maxRecommendedPvWp: "Max recommended PV",
  maxSystemVoltageV: "Max system voltage",
  pmaxWp: "Pmax",
  phaseCount: "จำนวน Phase",
  ratedAcKw: "Rated AC",
  startupVoltageV: "Startup voltage",
  vmpV: "Vmp",
  vocV: "Voc",
};

export function ReviewQueueItem({
  canDeleteDraft,
  canEnterSpec,
  isSelected,
  onSelectedChange,
  row,
}: {
  canDeleteDraft: boolean;
  canEnterSpec: boolean;
  isSelected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  row: ReviewQueueRow;
}) {
  const [state, action, isPending] = useActionState(reviewRevisionAction, initialState);
  const fields = row.criticalFields;
  const [confirmedFieldState, setConfirmedFieldState] = useState<Set<string>>(() => new Set());
  const confirmedFields = new Set(
    [...confirmedFieldState].filter((field) => fields.includes(field)),
  );
  const allFieldsConfirmed = fields.length > 0 && confirmedFields.size === fields.length;
  const someFieldsConfirmed = confirmedFields.size > 0 && !allFieldsConfirmed;
  const assetStatus = assetReviewStatus(row.assetState, row.hasSourceUrl);
  const canOpenSpec =
    canEnterSpec && (row.state === "draft" || row.state === "extracted_unverified");

  function toggleConfirmedField(field: string, checked: boolean) {
    setConfirmedFieldState((current) => {
      const next = new Set(current);
      if (checked) next.add(field);
      else next.delete(field);
      return next;
    });
  }

  return (
    <form
      action={action}
      className="review-item"
      data-selected={isSelected ? "true" : "false"}
      aria-labelledby={`review-${row.revisionId}`}
    >
      <input name="revisionId" type="hidden" value={row.revisionId} />
      <div className="review-item__head">
        <div className="review-item__identity">
          {onSelectedChange ? (
            <label className="review-item__select">
              <input
                aria-label={`เลือก ${row.exactModel} ${row.revisionLabel}`}
                checked={isSelected}
                onChange={(event) => onSelectedChange(event.target.checked)}
                type="checkbox"
              />
            </label>
          ) : null}
          <div>
          <small>{row.manufacturer} · {row.category === "pv_module" ? "PV Module" : "Inverter"}</small>
          <h3 id={`review-${row.revisionId}`}>{row.exactModel}</h3>
          <p>{row.revisionLabel}</p>
          </div>
        </div>
        <div className="review-item__head-actions">
          <span className="admin-status">{stateLabels[row.state]}</span>
          {row.aiImportBatchId ? (
            <span
              className="admin-status"
              title={`ยืนยันโดยระบบ import ชุด ${row.aiImportBatchId} ยังไม่มีคนตรวจ`}
            >
              AI import · ยังไม่มีคนตรวจ
            </span>
          ) : null}
          {canDeleteDraft && row.state === "draft" ? (
            <details className="review-item__menu">
              <summary aria-label={`เมนู Draft ${row.exactModel} ${row.revisionLabel}`}>
                <MoreHorizontal size={18} aria-hidden="true" />
                <span>เมนู</span>
              </summary>
              <button
                className="review-item__menu-delete"
                disabled={isPending}
                name="intent"
                onClick={(event) => {
                  if (!window.confirm(`ลบ Draft ${row.exactModel} · ${row.revisionLabel} และข้อมูลที่เกี่ยวข้องถาวร ใช่ไหม?`)) {
                    event.preventDefault();
                  }
                }}
                type="submit"
                value="delete_draft"
              >
                <Trash2 size={16} aria-hidden="true" />
                ลบ Draft
              </button>
            </details>
          ) : null}
        </div>
      </div>

      <ul className="review-item__sources" aria-label="แหล่งข้อมูล">
        <li data-tone={assetStatus.tone}>{assetStatus.label}</li>
        <li>{row.hasSourceUrl ? "มีลิงก์แหล่งข้อมูลทางการ" : "ไม่มีลิงก์แหล่งข้อมูลทางการ"}</li>
      </ul>

      {row.isBifacial ? (
        <p className="review-item__engineering-note" role="note">
          Bifacial policy: หาก revision นี้ยังไม่มี approved rear-side design case ระบบจะใช้ Front-side only โดยอัตโนมัติ และบันทึกนโยบายนี้ในผลคำนวณ
        </p>
      ) : null}

      {row.state === "extracted_unverified" ? (
        <fieldset className="review-item__confirm">
          <legend>ยืนยันค่าเทียบกับ Datasheet</legend>
          <div className="review-item__confirm-all">
            <label>
              <input
                aria-checked={someFieldsConfirmed ? "mixed" : allFieldsConfirmed}
                checked={allFieldsConfirmed}
                disabled={isPending || fields.length === 0}
                onChange={() => {
                  setConfirmedFieldState(allFieldsConfirmed ? new Set() : new Set(fields));
                }}
                ref={(input) => {
                  if (input) input.indeterminate = someFieldsConfirmed;
                }}
                type="checkbox"
              />
              เลือกทั้งหมด
            </label>
            <span aria-live="polite">เลือกแล้ว {confirmedFields.size}/{fields.length}</span>
          </div>
          {fields.map((field) => (
            <label key={field}>
              <input
                checked={confirmedFields.has(field)}
                disabled={isPending}
                name="confirmedFields"
                onChange={(event) => toggleConfirmedField(field, event.target.checked)}
                type="checkbox"
                value={field}
              />
              {fieldLabels[field] ?? field}
            </label>
          ))}
          <label className="review-item__wide">
            <span>หมายเหตุ</span>
            <input maxLength={500} name="note" placeholder="ไม่บังคับ" type="text" />
          </label>
        </fieldset>
      ) : null}

      {row.state === "extracted_unverified" ? (
        row.requiresEngineeringApproval ? (
          <p className="review-item__engineering-note" role="note">
            ค่า βVmp เป็น Derived ต้องให้ Super Admin ตรวจสูตร หน้าอ้างอิง และระบุเหตุผลอนุมัติ
          </p>
        ) : null
      ) : null}

      {row.state === "extracted_unverified" ? (
        <label className="review-item__wide">
          <span>
            {row.requiresEngineeringApproval
              ? "เหตุผลอนุมัติค่า Derived (อย่างน้อย 10 ตัวอักษร)"
              : "เหตุผลกรณียืนยันสเปกที่กรอกเอง (อย่างน้อย 10 ตัวอักษร)"}
          </span>
          <input
            maxLength={500}
            name="overrideReason"
            placeholder={row.requiresEngineeringApproval ? "เช่น ตรวจ γPmax และ αIsc หน้า 2 แล้ว อนุมัติใช้สำหรับ preliminary sizing" : "เช่น ตรวจกับ Datasheet หน้า 2 แล้ว"}
            type="text"
          />
        </label>
      ) : null}

      <label className="review-item__wide">
        <span>เหตุผล (ใช้เมื่อส่งกลับหรือ Recall)</span>
        <input maxLength={500} name="reason" placeholder="เช่น หน้า 2 ระบุ Voc ต่างจากที่กรอก" type="text" />
      </label>

      <div className="review-item__actions">
        {canOpenSpec ? (
          <Link className="button button--outline" href={`/admin/equipment/${row.revisionId}/spec`}>
            {row.state === "draft" ? "กรอกสเปก" : "แก้ไขสเปก"}
          </Link>
        ) : null}
        {row.state === "extracted_unverified" ? (
          <button className="button button--sun" disabled={isPending} name="intent" type="submit" value="verify">
            ยืนยันสเปก
          </button>
        ) : null}
        {row.state === "verified" ? (
          <button
            className="button button--sun"
            disabled={isPending || !assetStatus.publishReady}
            name="intent"
            title={assetStatus.publishReady ? undefined : assetStatus.label}
            type="submit"
            value="publish"
          >
            Publish
          </button>
        ) : null}
        {row.assetState === "scanning" ? (
          <button
            className="button button--outline"
            disabled={isPending}
            name="intent"
            type="submit"
            value="dispatch_scan"
          >
            <RefreshCw size={16} aria-hidden="true" />
            สั่งสแกนอีกครั้ง
          </button>
        ) : null}
        {row.state === "extracted_unverified" || row.state === "verified" ? (
          <button className="button button--outline" disabled={isPending} name="intent" type="submit" value="reject">
            ส่งกลับแก้ไข
          </button>
        ) : null}
        {row.state === "published" ? (
          <button className="button button--outline" disabled={isPending} name="intent" type="submit" value="recall">
            Recall
          </button>
        ) : null}
        {isPending ? <LoaderCircle className="spin" size={17} aria-hidden="true" /> : null}
      </div>

      {row.state === "verified" && !assetStatus.publishReady ? (
        <p className="review-item__publish-blocker" role="status">
          Publish จะเปิดใช้งานเมื่อ Datasheet สแกนผ่าน หรือมีลิงก์แหล่งข้อมูลทางการ
        </p>
      ) : null}

      <p data-status={state.status} role={state.status === "error" ? "alert" : "status"} className="review-item__message">
        {state.status === "success" ? <CheckCircle2 size={15} aria-hidden="true" /> : null}
        {state.message}
      </p>
    </form>
  );
}
