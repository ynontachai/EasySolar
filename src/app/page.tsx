import Link from "next/link";
import { ChevronRight, ClipboardCheck, ScanLine, SlidersHorizontal } from "lucide-react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

const steps = [
  { icon: ScanLine, title: "เลือกอุปกรณ์", description: "เลือกยี่ห้อ รุ่นอินเวอร์เตอร์ และกำลังแผงจากข้อมูลที่เผยแพร่" },
  { icon: SlidersHorizontal, title: "เปรียบเทียบรูปแบบการต่อ", description: "ดูแบบแนะนำหรือออกแบบ String และ MPPT เองตามข้อจำกัดของอุปกรณ์" },
  { icon: ClipboardCheck, title: "ตรวจรายละเอียด", description: "เปิดดู Datasheet สูตร และผลตรวจรายข้อก่อนส่งให้ทีมวิศวกรตรวจทาน" },
];

export default function HomePage() {
  return (
    <main className="landing">
      <SiteHeader currentPage="home" />
      <section className="landing-hero" id="calculator" aria-labelledby="landing-title">
        <p className="eyebrow landing-hero__eyebrow">PV EQUIPMENT INTELLIGENCE</p>
        <h1 id="landing-title">
          จับคู่แผงโซลาร์กับอินเวอร์เตอร์
          <br />
          ให้เป็นเรื่องง่าย <em>แค่คลิก</em>
        </h1>
        <p>เปรียบเทียบอุปกรณ์ หาแบบต่อที่เหมาะสม และตรวจสอบที่มาของผลคำนวณได้ในที่เดียว</p>
        <Link className="button button--sun landing-hero__cta" href="/checker">
          เริ่มคำนวณจับคู่ <ChevronRight aria-hidden="true" size={20} />
        </Link>
        <p className="landing-hero__note">สำหรับ EPC ผู้ติดตั้ง และวิศวกรโซลาร์ · ผลคำนวณเบื้องต้น ไม่ใช่แบบรับรอง</p>
      </section>
      <section className="landing-journey" aria-labelledby="journey-title">
        <h2 id="journey-title">เลือก ตรวจสอบ แล้วนำไปออกแบบต่อ</h2>
        <ol className="landing-journey__steps">
          {steps.map(({ icon: Icon, title, description }, index) => (
            <li key={title}>
              <span className="landing-journey__index">0{index + 1}</span>
              <Icon aria-hidden="true" size={28} strokeWidth={1.8} />
              <h3>{title}</h3>
              <p>{description}</p>
            </li>
          ))}
        </ol>
        <div className="landing-review" id="order">
          <div>
            <h2>มีแบบที่ต้องการตรวจทาน?</h2>
            <p>เลือกชุดอุปกรณ์ในเครื่องมือ และตรวจสอบผลก่อนส่งให้ทีมวิศวกร</p>
          </div>
          <Link className="button button--outline" href="/checker">เข้าเครื่องมือ <ChevronRight aria-hidden="true" size={18} /></Link>
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}
