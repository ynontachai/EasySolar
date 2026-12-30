"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { cartTotals, lineKey, type CartLine } from "@/domain/commerce/cart";
import { MAX_MOCK_SETS, parseSetQuantity } from "@/domain/commerce/mock-checkout";
import { replaceCart, useCart } from "./cart-store";

const labels = { inverter: "อินเวอร์เตอร์", pv_module: "แผงโซลาร์" };
const units = { inverter: "เครื่อง", pv_module: "แผง", set: "ชุด" };

function Description({ item }: { item: CartLine }) {
  if (item.kind !== "set") return <>
    <small>{labels[item.kind]}{item.demo && " · ข้อมูลตัวอย่าง"}</small>
    <h3>{item.name}</h3>
    <p>{item.spec}</p>
  </>;
  return <>
    <h3>{item.label} · {(item.designPowerWp / 1000).toFixed(2)} kW</h3>
    <small>ผ่านการตรวจเบื้องต้นฝั่ง DC{item.hasOverrides && " · มีค่าที่ผู้ใช้กรอก"}</small>
    <p>{item.inverter.manufacturer} {item.inverter.model} · 1 เครื่อง / ชุด</p>
    <p>{item.pvModule.manufacturer} {item.pvModule.model} · {item.modulesPerSet} แผง / ชุด</p>
    <details>
      <summary>การต่อ String / MPPT และรุ่นอ้างอิง</summary>
      {item.topology.map((tracker) => <p key={tracker.trackerIndex}>
        MPPT {tracker.trackerIndex} · {tracker.seriesModules.map((n, i) => `String ${i + 1} = ${n} แผง`).join(" · ") || "ไม่ใช้"}
      </p>)}
      <p>Inverter Rev. {item.inverter.revisionId}</p>
      <p>PV Rev. {item.pvModule.revisionId}</p>
    </details>
  </>;
}

function SummaryLink({ count }: { count: number }) {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const summary = document.getElementById("cart-summary");
    if (!summary) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (link.current) link.current.hidden = entry.isIntersecting;
    }, { rootMargin: "0px 0px -72px 0px" });
    observer.observe(summary);
    return () => observer.disconnect();
  }, []);
  return <a ref={link} className="cart-jump" href="#cart-summary">ดูสรุป {count} รายการ ↓</a>;
}

export function Cart({ from }: { from?: string }) {
  const items = useCart();
  const [invalid, setInvalid] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [removed, setRemoved] = useState<CartLine[] | null>(null);
  if (!items) return <section className="shop-shell" role="status">กำลังเปิดตะกร้า…</section>;
  const totals = cartTotals(items);
  const hasErrors = Object.keys(invalid).length > 0;

  function change(item: CartLine, value: string | null) {
    if (!items) return;
    const quantity = value === null ? null : parseSetQuantity(value);
    setConfirmed(false);
    const key = lineKey(item);
    const errors = { ...invalid };
    delete errors[key];
    if (value !== null && quantity === null) errors[key] = value;
    setInvalid(errors);
    if (value === null) {
      setRemoved(items);
      replaceCart(items.filter((entry) => entry !== item));
    } else if (quantity !== null) {
      setRemoved(null);
      replaceCart(items.map((entry) => entry === item ? { ...item, quantity } : entry));
    }
  }

  return (
    <section className="shop-shell">
      {from === "checker" ? <Link className="text-link" href="/checker"><ArrowLeft size={16} /> กลับไปเลือกแบบการต่อ</Link>
        : from === "products" ? <Link className="text-link" href="/products"><ArrowLeft size={16} /> กลับไปเลือกอุปกรณ์</Link>
        : <Link className="text-link" href="/"><ArrowLeft size={16} /> หน้าหลัก</Link>}
      <h1>ตะกร้าอุปกรณ์</h1>
      {removed && <div className="cart-undo" role="status">ลบรายการแล้ว <button onClick={() => { replaceCart(removed); setRemoved(null); setConfirmed(false); }}>เลิกทำ</button></div>}
      {!items.length ? (
        <div className="shop-card empty-cart">
          <ShoppingCart size={34} aria-hidden="true" />
          <h2>ยังไม่มีอุปกรณ์ในตะกร้า</h2>
          <Link href="/checker" className="button button--sun">คำนวณและจัดชุด</Link>
          <Link href="/products" className="button button--outline">เลือกซื้อรายชิ้น</Link>
        </div>
      ) : (
        <div className="cart-grid">
          <div>
            {[true, false].map((sets) => {
              const group = items.filter((entry) => (entry.kind === "set") === sets);
              return <section className="cart-group" key={String(sets)}>
                <div className="group-title">
                  <h2>{sets ? "ชุดจากการคำนวณ" : "อุปกรณ์รายชิ้น"}</h2>
                  <Link className="text-link" href={sets ? "/checker" : "/products"}><Plus size={16} />{sets ? "เพิ่มชุด" : "เพิ่มอุปกรณ์"}</Link>
                </div>
                {!sets && !!group.length && <p className="notice">อุปกรณ์รายชิ้นยังไม่ได้ตรวจความเข้ากันได้กับชุดหรืออุปกรณ์อื่นในตะกร้า</p>}
                {group.map((item) => {
                  const key = lineKey(item);
                  const error = invalid[key] !== undefined;
                  const title = item.kind === "set" ? `${item.label} ${item.inverter.model} ${item.pvModule.model}` : item.name;
                  return <article className="shop-card cart-row" key={key} aria-label={title}>
                    <div><Description item={item} /></div>
                    <div className="line-actions">
                      <div className="quantity">
                        <button disabled={item.quantity === 1 && !error} aria-label={`ลดจำนวน ${title}`} onClick={() => change(item, String(Math.max(1, item.quantity - 1)))}><Minus size={16} /></button>
                        <input aria-label={sets ? "จำนวนชุด" : "จำนวนรายชิ้น"} type="number" inputMode="numeric" min={1} max={MAX_MOCK_SETS} aria-invalid={error}
                          value={invalid[key] ?? item.quantity} onChange={(event) => change(item, event.target.value)} />
                        <button disabled={item.quantity === MAX_MOCK_SETS && !error} aria-label={`เพิ่มจำนวน ${title}`} onClick={() => change(item, String(Math.min(MAX_MOCK_SETS, item.quantity + 1)))}><Plus size={16} /></button>
                      </div>
                      <span>{units[item.kind]}</span>
                      <button className="remove-line" aria-label={`ลบ ${title}`} onClick={() => change(item, null)}><Trash2 size={16} /> ลบ</button>
                    </div>
                    {error && <p role="alert">ระบุจำนวนเต็ม 1–999</p>}
                  </article>;
                })}
              </section>;
            })}
          </div>
          <aside id="cart-summary" className="shop-card cart-summary">
            <h2>สรุปรายการอุปกรณ์</h2>
            <div aria-live="polite">
              {hasErrors ? <p>กรุณาแก้ไขจำนวนก่อนดูยอดรวม</p> : <>
                <p>{totals.set} ชุด · {items.filter((item) => item.kind !== "set").length} รายการแยก</p>
                <dl>{(["inverter", "pv_module"] as const).map((key) => totals[key] > 0 && (
                  <div key={key}><dt>{labels[key]}</dt><dd>{totals[key]} {units[key]}</dd></div>
                ))}</dl>
              </>}
            </div>
            <p>รอเสนอราคาเป็นการส่วนตัว</p>
            <small>โหมดทดลอง ยังไม่ส่งคำขอจริงหรือรับชำระเงิน ทีมวิศวกรต้องตรวจทานก่อนยืนยันชุดและอุปกรณ์ประกอบ</small>
            <button className="button button--sun" disabled={hasErrors || confirmed} onClick={() => { setConfirmed(true); setRemoved(null); }}>จำลองขอใบเสนอราคา</button>
            {confirmed && <p role="status">จำลองสำเร็จ ข้อมูลยังไม่ได้ส่งถึง EasySolar</p>}
          </aside>
          <SummaryLink count={items.length} />
        </div>
      )}
    </section>
  );
}
