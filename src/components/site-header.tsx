"use client";

import Link from "next/link";
import { Menu, ShoppingCart, Sun } from "lucide-react";
import { useCart } from "./cart-store";

export function SiteHeader({ inverse = false, currentPage }: {
  inverse?: boolean;
  currentPage?: "home" | "checker" | "products" | "cart";
}) {
  const items = useCart();
  const links = <>
    <Link href="/checker" aria-current={currentPage === "checker" ? "page" : undefined}>คำนวณจัดชุด</Link>
    <Link href="/products" aria-current={currentPage === "products" ? "page" : undefined}>เลือกซื้ออุปกรณ์</Link>
  </>;
  return (
    <header className={`site-header solar-header ${inverse ? "site-header--inverse" : ""}`}>
      <Link className="brand" href="/" aria-label="EasySolar หน้าหลัก" aria-current={currentPage === "home" ? "page" : undefined}>
        <span className="brand__mark"><Sun size={18} aria-hidden="true" /></span>EasySolar
      </Link>
      <nav className="main-nav" aria-label="เมนูหลัก">{links}</nav>
      <Link href={currentPage === "checker" || currentPage === "products" ? `/cart?from=${currentPage}` : "/cart"}
        className="cart-link" aria-current={currentPage === "cart" ? "page" : undefined}>
        <ShoppingCart size={18} aria-hidden="true" /> ตะกร้า
        {items?.length ? <strong>{items.length}</strong> : null}
      </Link>
      <details className="mobile-nav" onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }
      }} onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}>
        <summary aria-label="เปิดเมนูหลัก"><Menu size={22} aria-hidden="true" /></summary>
        <nav className="mobile-nav__panel" aria-label="เมนูหลักสำหรับมือถือ">{links}</nav>
      </details>
    </header>
  );
}
