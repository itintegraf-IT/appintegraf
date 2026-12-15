"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BookOpen,
  ClipboardList,
  LogOut,
  Package,
  ShoppingCart,
  Store,
} from "lucide-react";

type MeUser = {
  id: number;
  email: string;
  name: string | null;
  customer_name: string;
};

const AUTH_PAGES = ["/public/iml-eshop/login", "/public/iml-eshop/set-password"];
const PUBLIC_PAGES = [...AUTH_PAGES, "/public/iml-eshop/navod"];

export function EshopShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isAuthPage = AUTH_PAGES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
  const isPublicPage = PUBLIC_PAGES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
  const isNavodPage =
    pathname === "/public/iml-eshop/navod" ||
    pathname.startsWith("/public/iml-eshop/navod/");
  const [user, setUser] = useState<MeUser | null>(null);
  const [cartCount, setCartCount] = useState(0);

  useEffect(() => {
    if (isAuthPage) {
      setUser(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/public/iml-eshop/me");
      if (res.status === 401) {
        if (isPublicPage) {
          if (!cancelled) setUser(null);
          return;
        }
        router.replace("/public/iml-eshop/login");
        return;
      }
      if (!res.ok || cancelled) return;
      const data = await res.json();
      if (!cancelled) setUser(data.user);
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthPage, isPublicPage, pathname, router]);

  useEffect(() => {
    if (isAuthPage || !user) return;
    const key = `iml-eshop-cart:${user.id}`;
    const read = () => {
      try {
        const raw = localStorage.getItem(key);
        const items = raw ? (JSON.parse(raw) as Array<{ quantity: number }>) : [];
        setCartCount(
          Array.isArray(items)
            ? items.reduce((s, it) => s + (Number(it.quantity) || 0), 0)
            : 0
        );
      } catch {
        setCartCount(0);
      }
    };
    read();
    const onStorage = () => read();
    window.addEventListener("storage", onStorage);
    window.addEventListener("iml-eshop-cart", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("iml-eshop-cart", onStorage);
    };
  }, [isAuthPage, user, pathname]);

  async function logout() {
    await fetch("/api/public/iml-eshop/auth/logout", { method: "POST" });
    setUser(null);
    router.replace("/public/iml-eshop/login");
  }

  if (isAuthPage) {
    return <>{children}</>;
  }

  const nav = [
    { href: "/public/iml-eshop", label: "Katalog", icon: Store },
    { href: "/public/iml-eshop/cart", label: "Košík", icon: ShoppingCart },
    { href: "/public/iml-eshop/orders", label: "Objednávky", icon: Package },
    {
      href: "/public/iml-eshop/inquiries",
      label: "Poptávky",
      icon: ClipboardList,
    },
  ];

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-[#303d48]/10 bg-white shadow-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link
              href={user ? "/public/iml-eshop" : "/public/iml-eshop/login"}
              className="flex items-center gap-3"
            >
              <Image
                src="/public/brand/integraf/IG_logo_color_small.png"
                alt="Integraf"
                width={140}
                height={38}
                className="h-9 w-auto"
                priority
              />
              <span className="hidden border-l border-gray-200 pl-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#303d48] sm:inline">
                IML objednávky
              </span>
            </Link>
          </div>
          <nav className="flex items-center gap-1 sm:gap-2">
            {user
              ? nav.map((item) => {
                  const active =
                    item.href === "/public/iml-eshop"
                      ? pathname === item.href
                      : pathname.startsWith(item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-sm font-semibold transition-colors ${
                        active
                          ? "bg-[#E40101]/10 text-[#E40101]"
                          : "text-[#303d48] hover:bg-gray-50"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="hidden sm:inline">{item.label}</span>
                      {item.href.endsWith("/cart") && cartCount > 0 ? (
                        <span className="rounded-full bg-[#E40101] px-1.5 text-[10px] font-bold text-white">
                          {cartCount}
                        </span>
                      ) : null}
                    </Link>
                  );
                })
              : null}
            <Link
              href="/public/iml-eshop/navod"
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-sm font-semibold transition-colors ${
                isNavodPage
                  ? "bg-[#E40101]/10 text-[#E40101]"
                  : "text-[#303d48] hover:bg-gray-50"
              }`}
              title="Návod pro uživatele"
            >
              <BookOpen className="h-4 w-4" />
              <span className="hidden sm:inline">Návod</span>
            </Link>
            {user ? (
              <>
                <div className="ml-2 hidden max-w-[180px] truncate text-right text-xs text-gray-500 md:block">
                  <div className="truncate font-semibold text-[#303d48]">
                    {user.customer_name}
                  </div>
                  <div className="truncate">{user.name || user.email}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="ml-1 inline-flex items-center gap-1 rounded-md border border-gray-200 px-2.5 py-2 text-sm font-semibold text-[#303d48] hover:bg-gray-50"
                  title="Odhlásit"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <Link
                href="/public/iml-eshop/login"
                className="ml-1 inline-flex items-center rounded-md bg-[#E40101] px-3 py-2 text-sm font-semibold text-white hover:bg-[#c40101]"
              >
                Přihlásit
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
