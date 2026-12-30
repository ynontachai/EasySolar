import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

function SolarDiagram({ connected }: { connected: boolean }) {
  return (
    <svg className="solar-diagram" viewBox="0 0 400 156" fill="none" aria-hidden="true">
      <circle cx={connected ? 252 : 192} cy="68" r="60" fill="#ffad33" />
      <g stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        {connected && <path d="M131 100h62q9 0 9-9V75q0-9 9-9h45M154 121h63q9 0 9-9V92q0-9 9-9h21" />}
        <g transform={connected ? "translate(60 35) skewX(-14)" : "translate(85 20) skewX(-14)"}>
          <rect width="124" height="102" rx="3" fill="#ecf1ff" />
          <rect x="5" y="5" width="114" height="92" fill="#3452a4" stroke="#192950" />
          <path d="M24 5v92M43 5v92M62 5v92M81 5v92M100 5v92M5 28h114M5 51h114M5 74h114" stroke="#d1ddff" strokeWidth="1.4" />
        </g>
        <g transform={connected ? "translate(256 31)" : "translate(216 44)"}>
          <rect x="4" y="4" width="86" height="92" rx="12" fill="currentColor" />
          <rect width="86" height="92" rx="12" fill="#fffef8" stroke="#18294d" />
          <path d="M1 67h84" stroke="#18294d" />
          <rect x="27" y="23" width="32" height="13" rx="6.5" fill="#18294d" stroke="none" />
          <circle cx="36" cy="29" r="3" fill="#73e5c4" stroke="none" />
          <path d="M28 94v8m14-8v8m14-8v8" strokeWidth="5" />
        </g>
      </g>
    </svg>
  );
}

export default function HomePage() {
  return (
    <main className="solar-page">
      <SiteHeader currentPage="home" />
      <section className="shop-shell service-hub" id="calculator">
        <h1>วันนี้คุณอยากทำอะไร<span>?</span></h1>
        <div className="service-options" id="order">
          <Link href="/checker" className="service-option" aria-labelledby="design-action">
            <SolarDiagram connected />
            <h2>คำนวณและจัดชุดโซลาร์</h2>
            <p>จับคู่แผงกับอินเวอร์เตอร์ เปรียบเทียบการต่อ String และดูผลตรวจแต่ละ MPPT</p>
            <span id="design-action" className="button button--sun">เริ่มคำนวณจับคู่ <ArrowRight size={18} /></span>
          </Link>
          <Link href="/products" className="service-option" aria-labelledby="products-action">
            <SolarDiagram connected={false} />
            <h2>เลือกซื้ออุปกรณ์รายชิ้น</h2>
            <p>ค้นหาแผงโซลาร์และอินเวอร์เตอร์ตามยี่ห้อ รุ่น หรือกำลังไฟ</p>
            <span id="products-action" className="button button--ink">ดูอุปกรณ์ <ArrowRight size={18} /></span>
          </Link>
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}
