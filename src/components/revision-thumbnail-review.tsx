"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DatasheetThumbnailReviewItem } from "@/lib/server/datasheet-thumbnail-repository";

function ThumbnailReview({ item, revisionId }: { item: DatasheetThumbnailReviewItem; revisionId: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [resolved, setResolved] = useState(false);

  async function review(decision: "approved" | "rejected") {
    setBusy(true);
    setFeedback("");
    try {
      const response = await fetch(`/api/v1/admin/datasheet-thumbnails/${item.assetId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note }),
      });
      if (!response.ok) throw new Error((await response.json()).message ?? "บันทึกผลตรวจรูปไม่สำเร็จ");
      setResolved(true);
      router.refresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "บันทึกผลตรวจรูปไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="revision-thumbnail-review__item">
      {item.imageReady ? (
        <Image alt={item.altText} className="revision-thumbnail-review__image" height={120}
          src={`/api/v1/datasheet-thumbnails/${item.assetId}`} width={120} unoptimized />
      ) : <p>รออัปโหลดรูป</p>}
      <div>
        <strong>{item.decision === "approved" ? "รูปที่อนุมัติแล้ว" : "รูปที่รอตรวจ"}</strong>
        <p>Datasheet หน้า {item.page} · {item.method === "ai_crop" ? "AI เสนอกรอบรูป" : "เลือกกรอบรูปเอง"} · {item.confidence}</p>
        {item.sourceReady && (
          <a className="admin-spec-thumbnail-link" href={`/api/v1/admin/datasheets/revisions/${revisionId}/preview#page=${item.page}`} rel="noreferrer" target="_blank">
            เปิดหน้าอ้างอิงใน Datasheet
          </a>
        )}
        {item.decision === "pending" && (
          <div className="revision-thumbnail-review__actions">
            {!item.sourceReady && <p>อนุมัติรูปได้เมื่อไฟล์ Datasheet พร้อมใช้งาน</p>}
            <label htmlFor={`thumbnail-note-${item.assetId}`}>ผลตรวจรุ่นและสิทธิ์ใช้รูป</label>
            <input id={`thumbnail-note-${item.assetId}`} maxLength={500} onChange={(event) => setNote(event.target.value)} value={note} />
            <div>
              <button className="button button--sun" type="button" disabled={!item.imageReady || !item.sourceReady || note.trim().length < 5 || busy || resolved} onClick={() => void review("approved")}>อนุมัติรูป</button>
              <button className="button button--outline" type="button" disabled={note.trim().length < 5 || busy || resolved} onClick={() => void review("rejected")}>ไม่อนุมัติ</button>
            </div>
            {feedback && <p role="alert">{feedback}</p>}
          </div>
        )}
      </div>
    </article>
  );
}

export function RevisionThumbnailReview({ items, revisionId }: { items: DatasheetThumbnailReviewItem[]; revisionId: string }) {
  return (
    <section className="revision-thumbnail-review" aria-labelledby="revision-thumbnail-heading">
      <h2 id="revision-thumbnail-heading">รูปสินค้าจาก Datasheet</h2>
      {items.length ? items.map((item) => <ThumbnailReview key={item.assetId} item={item} revisionId={revisionId} />) : <p>Revision นี้ยังไม่มีรูปที่เสนอให้ตรวจ</p>}
    </section>
  );
}
