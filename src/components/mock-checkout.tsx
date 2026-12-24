"use client";

import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { MAX_MOCK_SETS, mockTotals, parseSetQuantity, type MockDraft } from "@/domain/commerce/mock-checkout";

export function MockCheckout({ draft, onClose }: { draft: MockDraft; onClose: () => void }) {
  const { snapshot } = draft;
  const dialog = useRef<HTMLDialogElement>(null);
  const [quantityInput, setQuantityInput] = useState("1");
  const [confirmedQuantity, setConfirmedQuantity] = useState<number | null>(null);
  const quantity = parseSetQuantity(quantityInput);
  const totals = quantity === null ? null : mockTotals(snapshot, quantity);
  const { inverter, pvModule } = snapshot.calculation.equipment;

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  function closeCheckout() {
    dialog.current?.close();
    onClose();
  }

  function updateQuantity(next: string) {
    setQuantityInput(next);
    setConfirmedQuantity(null);
  }

  return (
    <dialog ref={dialog} className="mock-checkout" aria-labelledby="checkout-title" onCancel={(event) => {
      event.preventDefault();
      closeCheckout();
    }}>
      <div className="mock-checkout__content">
        <header>
          <span className="eyebrow">CHECKOUT · จำลอง · {draft.id}</span>
          <h2 id="checkout-title">สรุปชุดอุปกรณ์ที่เลือก</h2>
          <p>ทดลองจัดชุดเพื่อขอใบเสนอราคา ไม่มีการส่งคำขอจริงหรือรับชำระเงิน</p>
        </header>
        <section className="mock-checkout__card" aria-labelledby="checkout-set-title">
          <h3 id="checkout-set-title">{snapshot.label} · {(snapshot.designPowerWp / 1000).toFixed(2)} kW (กำลังออกแบบ)</h3>
          <dl className="mock-checkout__items">
            <div><dt>อินเวอร์เตอร์ · 1 เครื่อง / ชุด</dt><dd>{inverter.manufacturer} {inverter.model}</dd><dd className="mock-checkout__revision">Revision: {inverter.revisionId}</dd></div>
            <div><dt>แผง PV · {snapshot.modulesPerSet} แผง / ชุด</dt><dd>{pvModule.manufacturer} {pvModule.model}</dd><dd className="mock-checkout__revision">Revision: {pvModule.revisionId}</dd></div>
          </dl>
          <details>
            <summary>ดูรูปแบบ String / MPPT ที่เลือก</summary>
            <ul>{snapshot.topology.map((tracker) => (
              <li key={tracker.trackerIndex}>MPPT {tracker.trackerIndex}: {tracker.seriesModules.map((modules, index) => `String ${index + 1} = ${modules} แผง`).join(" · ") || "ไม่ใช้"}</li>
            ))}</ul>
          </details>
          <p className="mock-checkout__note">ชุดนี้ระบุเฉพาะอินเวอร์เตอร์และแผง ยังไม่รวมการยืนยัน BOS หรือบริการติดตั้ง</p>
        </section>
        <section className="mock-checkout__card" aria-labelledby="checkout-quantity-title">
          <h3 id="checkout-quantity-title">จำนวนชุดแบบเดียวกัน</h3>
          <div className="mock-checkout__quantity">
            <button type="button" aria-label="ลดจำนวนชุด" disabled={quantity === null || quantity <= 1} onClick={() => updateQuantity(String(quantity! - 1))}><Minus size={18} aria-hidden="true" /></button>
            <input aria-label="จำนวนชุด" aria-invalid={quantity === null} aria-describedby="checkout-quantity-help" type="number" min={1} max={MAX_MOCK_SETS} step={1} inputMode="numeric" value={quantityInput} onChange={(event) => updateQuantity(event.target.value)} />
            <button type="button" aria-label="เพิ่มจำนวนชุด" disabled={quantity === null || quantity >= MAX_MOCK_SETS} onClick={() => updateQuantity(String(quantity! + 1))}><Plus size={18} aria-hidden="true" /></button>
          </div>
          <p id="checkout-quantity-help">{quantity === null ? "กรุณาระบุจำนวนเต็ม 1–999 ชุด" : "จำนวนแผงต่อชุดและรูปแบบการต่อจะไม่เปลี่ยน"}</p>
          <div aria-live="polite" aria-atomic="true" className="mock-checkout__totals">
            <span>จำนวนรวม</span>
            {totals ? <strong>อินเวอร์เตอร์ {totals.inverters} เครื่อง · แผง PV {totals.modules} แผง</strong> : <strong>ยังคำนวณจำนวนรวมไม่ได้</strong>}
          </div>
        </section>
        <section className="mock-checkout__card">
          <h3>สถานะข้อเสนอ</h3>
          <p><strong>รอเสนอราคาเป็นการส่วนตัว</strong></p>
          <p>ผ่านการตรวจเบื้องต้นเท่านั้น ต้องให้ทีมวิศวกรตรวจทานก่อนยืนยันการจัดชุด</p>
          <p>ไม่แสดงราคาและไม่เปิดรับชำระเงินออนไลน์</p>
        </section>
        {confirmedQuantity !== null ? <p role="status" className="mock-checkout__confirmed">จำลองการยืนยันคำขอ {confirmedQuantity} ชุดสำเร็จ ข้อมูลยังไม่ได้ส่งถึง EasySolar</p> : null}
        <div className="mock-checkout__actions">
          <button type="button" className="button button--outline" onClick={closeCheckout}>กลับไป Checker</button>
          <button type="button" className="button button--sun" disabled={quantity === null || confirmedQuantity !== null} onClick={() => setConfirmedQuantity(quantity)}>จำลองยืนยันคำขอ</button>
        </div>
      </div>
    </dialog>
  );
}
