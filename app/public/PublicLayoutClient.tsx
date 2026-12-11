"use client";

import { usePathname } from "next/navigation";
import { PublicSiteHeader } from "./PublicSiteHeader";

export function PublicLayoutClient({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const bare =
    pathname.startsWith("/public/iml-eshop") ||
    pathname.startsWith("/public/kiosk");

  if (bare) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <PublicSiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
