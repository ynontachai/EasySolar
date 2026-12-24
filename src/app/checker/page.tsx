import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";
import { CheckerWorkspace } from "@/components/checker-workspace";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { loadCheckerData } from "@/lib/server/checker-data";

export const metadata: Metadata = { title: "เครื่องมือจับคู่แผง–อินเวอร์เตอร์" };

export default async function CheckerPage() {
  await connection();
  const data = await loadCheckerData();

  return (
    <main className="checker-page">
      <SiteHeader currentPage="checker" />
      <section className="landing-calculator" id="calculator" aria-labelledby="checker-title">
        <div className="checker-intro">
          <Link className="checker-intro__back" href="/"><ArrowLeft aria-hidden="true" size={18} /> หน้าหลัก</Link>
          <p className="eyebrow">PV / INVERTER CHECKER</p>
          <h1 id="checker-title">จับคู่แผงกับอินเวอร์เตอร์</h1>
          <p>เลือกอุปกรณ์เพื่อดูรูปแบบการต่อที่เหมาะสม หรือออกแบบการต่อเอง แล้วเปิดดูรายละเอียดทางวิศวกรรมได้</p>
        </div>
        {data.initialResult ? (
          <CheckerWorkspace
            initialInverterId={data.initialInverterId}
            initialPvModuleId={data.initialPvModuleId}
            initialResult={data.initialResult}
            inverterOptions={data.inverterOptions}
            lineOaUrl={process.env.NEXT_PUBLIC_LINE_OA_URL}
            pvOptions={data.pvOptions}
          />
        ) : (
          <p role="alert">ยังไม่มีอุปกรณ์ที่พร้อมให้คำนวณ กรุณาลองใหม่ภายหลัง</p>
        )}
      </section>
      <SiteFooter />
    </main>
  );
}
