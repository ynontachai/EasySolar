import { connection } from "next/server";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Products } from "@/components/products";
import { loadCatalogOptions } from "@/lib/server/checker-data";

export const metadata = { title: "เลือกซื้ออุปกรณ์รายชิ้น" };

export default async function ProductsPage() {
  await connection();
  const { inverterOptions, pvOptions } = await loadCatalogOptions();
  return (
    <main className="solar-page">
      <SiteHeader currentPage="products" />
      <Products inverters={inverterOptions} panels={pvOptions} />
      <SiteFooter />
    </main>
  );
}
