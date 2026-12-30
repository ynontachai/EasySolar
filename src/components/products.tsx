"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Cpu, Grid3X3, Plus, Search } from "lucide-react";
import type { CheckerEquipmentOption } from "./checker-workspace";
import type { ProductLine } from "@/domain/commerce/cart";
import { addToCart, useCart } from "./cart-store";

const categories = { all: "ทั้งหมด", inverter: "อินเวอร์เตอร์", pv_module: "แผงโซลาร์" };
type Category = keyof typeof categories;

export function Products({ inverters, panels }: { inverters: CheckerEquipmentOption[]; panels: CheckerEquipmentOption[] }) {
  const [category, setCategory] = useState<Category>("all");
  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("");
  const [notice, setNotice] = useState("");
  const [limit, setLimit] = useState(12);
  const cart = useCart();
  const options = useMemo(() => [
    ...inverters.map((item) => ({ ...item, kind: "inverter" as const })),
    ...panels.map((item) => ({ ...item, kind: "pv_module" as const })),
  ].filter((item) => category === "all" || item.kind === category), [category, inverters, panels]);
  const brands = [...new Set(options.map((item) => item.manufacturer))].sort();
  const quantities = new Map(cart?.flatMap((line) =>
    line.kind === "inverter" || line.kind === "pv_module" ? [[line.id, line.quantity] as const] : [],
  ));
  const words = query.toLowerCase().trim().split(/\s+/);
  const results = options.filter((item) => {
    const text = [item.manufacturer, item.model, item.primarySpec, item.secondarySpec, item.inverterType].join(" ").toLowerCase();
    return (!brand || item.manufacturer === brand) && words.every((word) => text.includes(word));
  });

  function filter(next: Category) {
    setCategory(next);
    setBrand("");
    setQuery("");
    setNotice("");
    setLimit(12);
  }

  function add(item: ProductLine) {
    const added = addToCart(item);
    setNotice(added ? `เพิ่ม ${item.name} แล้ว` : "เพิ่มได้สูงสุด 999 ชิ้นต่อรายการ");
  }

  return (
    <section className="shop-shell">
      <Link className="text-link" href="/"><ArrowLeft size={16} /> หน้าหลัก</Link>
      <h1>เลือกซื้ออุปกรณ์รายชิ้น</h1>
      <p>เลือกได้หลายยี่ห้อและหลายรุ่น โดยไม่ต้องจัดชุดก่อน</p>
      <div className="choice-bar" role="group" aria-label="หมวดอุปกรณ์">
        {(Object.keys(categories) as Category[]).map((key) => (
          <button key={key} aria-pressed={key === category} onClick={() => filter(key)}>{categories[key]}</button>
        ))}
      </div>
      <div className="product-filters">
        <label><Search size={18} aria-hidden="true" /><input type="search" aria-label="ค้นหาอุปกรณ์" placeholder="ค้นหายี่ห้อ รุ่น หรือกำลังไฟ" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(12); }} /></label>
        <select aria-label="ยี่ห้อ" value={brand} onChange={(event) => { setBrand(event.target.value); setLimit(12); }}>
          <option value="">ทุกยี่ห้อ</option>
          {brands.map((name) => <option key={name}>{name}</option>)}
        </select>
      </div>
      <p className="result-count" aria-live="polite">พบ {results.length} รุ่น</p>
      <div className="product-grid">
        {results.slice(0, limit).map((item) => {
          const Icon = item.kind === "inverter" ? Cpu : Grid3X3;
          const name = `${item.manufacturer} ${item.model}`;
          const quantity = quantities.get(item.value);
          return (
            <article className="shop-card product" key={item.value} aria-label={name}>
              <div className="product-art">
                {item.imageUrl ? <Image src={item.imageUrl} width={140} height={104} unoptimized alt={item.imageAlt ?? ""} /> : <Icon size={58} strokeWidth={1.25} aria-hidden="true" />}
              </div>
              <small>{categories[item.kind]} · {item.primarySpec}{item.isDemo && " · ตัวอย่าง"}</small>
              <h2>{name}</h2>
              <p>{item.secondarySpec}</p>
              {item.datasheetPath && <a className="text-link" href={item.datasheetPath} target="_blank" rel="noreferrer">ดู Datasheet</a>}
              <button className="button button--ink" onClick={() => add({ kind: item.kind, id: item.value, name, spec: item.primarySpec, demo: item.isDemo, quantity: 1 })}>
                <Plus size={17} /> {quantity ? `เพิ่มอีก · ในตะกร้า ${quantity}` : "เพิ่มลงตะกร้า"}
              </button>
            </article>
          );
        })}
      </div>
      {!results.length && <div className="empty-cart shop-card"><h2>{options.length ? "ไม่พบรุ่นที่ค้นหา" : "ยังไม่มีรุ่นที่เผยแพร่ในหมวดนี้"}</h2>
        <button className="text-link" onClick={() => filter("all")}>ดูทุกหมวดและล้างตัวกรอง</button></div>}
      {results.length > limit && <button className="text-link" onClick={() => setLimit(limit + 12)}>แสดงรุ่นเพิ่มเติม</button>}
      {!!cart?.length && <div className="cart-strip">
        <span role="status">{notice || `ในตะกร้า ${cart.length} รายการ`}</span>
        <Link href="/cart?from=products" className="button button--sun">ดูตะกร้า ({cart.length}) <ArrowRight size={16} /></Link>
      </div>}
    </section>
  );
}
