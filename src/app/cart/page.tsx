import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Cart } from "@/components/cart";

export const metadata = { title: "ตะกร้าอุปกรณ์" };

export default async function CartPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  return (
    <main className="solar-page">
      <SiteHeader currentPage="cart" />
      <Cart from={from} />
      <SiteFooter />
    </main>
  );
}
