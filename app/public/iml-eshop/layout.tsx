import type { Metadata } from "next";
import { Montserrat } from "next/font/google";
import { EshopShell } from "./_components/EshopShell";

const montserrat = Montserrat({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "600", "700", "800"],
  variable: "--font-eshop-montserrat",
  display: "swap",
});

export const metadata: Metadata = {
  title: "IML objednávky | Integraf",
  description: "Zákaznický portál IML objednávek Integraf",
  icons: {
    icon: "/public/brand/integraf/cropped-IG_fa.png",
  },
};

export default function ImlEshopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      className={`${montserrat.variable} min-h-screen bg-[#f7f8f9] font-[family-name:var(--font-eshop-montserrat)] text-[#303d48] antialiased`}
    >
      <EshopShell>{children}</EshopShell>
    </div>
  );
}
