"use client";

import { useActionState, useMemo, useState } from "react";
import { CheckCircle2, LoaderCircle, Send, Trash2 } from "lucide-react";
import {
  bulkReviewRevisionAction,
  type ReviewActionState,
} from "@/app/admin/(protected)/equipment/review-actions";
import { assetReviewStatus } from "@/domain/catalog/review-workflow";
import type { ReviewQueueRow } from "@/lib/server/review-repository";
import { ReviewQueueItem } from "./review-queue-item";

const initialState: ReviewActionState = { message: "", status: "idle" };

export function ReviewQueueList({
  canDeleteDraft,
  canEnterSpec,
  rows,
}: {
  canDeleteDraft: boolean;
  canEnterSpec: boolean;
  rows: ReviewQueueRow[];
}) {
  const [selectedIdState, setSelectedIdState] = useState<Set<string>>(() => new Set());
  const [state, action, isPending] = useActionState(bulkReviewRevisionAction, initialState);
  const selectedIds = useMemo(() => {
    const availableIds = new Set(rows.map((row) => row.revisionId));
    return new Set([...selectedIdState].filter((id) => availableIds.has(id)));
  }, [rows, selectedIdState]);

  const selectedRows = useMemo(
    () => rows.filter((row) => selectedIds.has(row.revisionId)),
    [rows, selectedIds],
  );
  const publishableRows = selectedRows.filter(
    (row) => row.state === "verified" && assetReviewStatus(row.assetState, row.hasSourceUrl).publishReady,
  );
  const deletableRows = canDeleteDraft
    ? selectedRows.filter((row) => row.state === "draft")
    : [];
  const duplicatePublishModels = new Set(
    publishableRows
      .filter(
        (row, index, candidates) =>
          candidates.findIndex((candidate) => candidate.productModelId === row.productModelId) !== index,
      )
      .map((row) => row.productModelId),
  );
  const hasPublishConflict = duplicatePublishModels.size > 0;
  const allSelected = rows.length > 0 && selectedIds.size === rows.length;
  const partiallySelected = selectedIds.size > 0 && !allSelected;

  function toggleAll() {
    setSelectedIdState(allSelected ? new Set() : new Set(rows.map((row) => row.revisionId)));
  }

  function toggleRow(revisionId: string, selected: boolean) {
    setSelectedIdState((current) => {
      const next = new Set(current);
      if (selected) next.add(revisionId);
      else next.delete(revisionId);
      return next;
    });
  }

  return (
    <>
      <form action={action} className="review-bulk" aria-label="จัดการรายการที่เลือก">
        <label className="review-bulk__select-all">
          <input
            aria-checked={partiallySelected ? "mixed" : allSelected}
            checked={allSelected}
            onChange={toggleAll}
            ref={(input) => {
              if (input) input.indeterminate = partiallySelected;
            }}
            type="checkbox"
          />
          <span>เลือกทั้งหมด</span>
        </label>

        <div className="review-bulk__summary" aria-live="polite">
          <strong>เลือก {selectedIds.size} รายการ</strong>
          <span>Publish ได้ {publishableRows.length} · ลบ Draft ได้ {deletableRows.length}</span>
          {hasPublishConflict ? (
            <span className="review-bulk__warning">เลือกหลาย revision ของ Model เดียวกัน กรุณาเลือก Publish เพียง revision เดียว</span>
          ) : null}
        </div>

        <div className="review-bulk__actions">
          <button
            className="button button--sun"
            disabled={isPending || publishableRows.length === 0 || hasPublishConflict}
            name="intent"
            type="submit"
            value="bulk_publish"
          >
            <Send size={16} aria-hidden="true" />
            Publish ({publishableRows.length})
          </button>
          {canDeleteDraft ? (
            <button
              className="button button--danger-outline"
              disabled={isPending || deletableRows.length === 0}
              name="intent"
              onClick={(event) => {
                if (!window.confirm(`ลบ Draft ${deletableRows.length} รายการและข้อมูลที่เกี่ยวข้องถาวร ใช่ไหม?`)) {
                  event.preventDefault();
                }
              }}
              type="submit"
              value="bulk_delete_draft"
            >
              <Trash2 size={16} aria-hidden="true" />
              ลบ Draft ({deletableRows.length})
            </button>
          ) : null}
          {isPending ? <LoaderCircle className="spin" size={17} aria-hidden="true" /> : null}
        </div>

        {(state.message || isPending) ? (
          <p
            className="review-bulk__message"
            data-status={state.status}
            role={state.status === "error" ? "alert" : "status"}
          >
            {state.status === "success" ? <CheckCircle2 size={15} aria-hidden="true" /> : null}
            {isPending ? "กำลังดำเนินการ…" : state.message}
          </p>
        ) : null}

        {publishableRows.map((row) => (
          <input key={`publish-${row.revisionId}`} name="publishRevisionIds" type="hidden" value={row.revisionId} />
        ))}
        {deletableRows.map((row) => (
          <input key={`delete-${row.revisionId}`} name="deleteRevisionIds" type="hidden" value={row.revisionId} />
        ))}
      </form>

      <div className="review-queue__list">
        {rows.map((row) => (
          <ReviewQueueItem
            canDeleteDraft={canDeleteDraft}
            canEnterSpec={canEnterSpec}
            isSelected={selectedIds.has(row.revisionId)}
            key={row.revisionId}
            onSelectedChange={(selected) => toggleRow(row.revisionId, selected)}
            row={row}
          />
        ))}
      </div>
    </>
  );
}
