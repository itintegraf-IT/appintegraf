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
  X,
} from "lucide-react";

type MeUser = {
  id: number;
  email: string;
  name: string | null;
  customer_name: string;
  customer_id?: number;
  staff_preview?: boolean;
  staff_user_id?: number;
  staff_name?: string | null;
};

type NewProduct = {
  id: number;
  ig_code: string | null;
  client_name: string | null;
  ig_short_name: string | null;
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
  const [newProducts, setNewProducts] = useState<NewProduct[]>([]);
  const [ackBusy, setAckBusy] = useState(false);

  useEffect(() => {
    if (isAuthPage) {
      setUser(null);
      setNewProducts([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/public/iml-eshop/me");
      if (res.status === 401) {
        if (isPublicPage) {
          if (!cancelled) {
            setUser(null);
            setNewProducts([]);
          }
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
    if (isAuthPage || isPublicPage || !user) {
      if (!user) setNewProducts([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/public/iml-eshop/new-products");
      if (!res.ok || cancelled) return;
      const data = await res.json().catch(() => ({}));
      if (cancelled) return;
      setNewProducts(Array.isArray(data.products) ? data.products : []);
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthPage, isPublicPage, user]);

  useEffect(() => {
    if (isAuthPage || !user) return;
    const key =
      user.staff_preview &&
      user.staff_user_id != null &&
      user.customer_id != null
        ? `iml-eshop-cart:staff:${user.staff_user_id}:${user.customer_id}`
        : `iml-eshop-cart:${user.id}`;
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
    setNewProducts([]);
    router.replace("/public/iml-eshop/login");
  }

  async function exitStaffPreview() {
    await fetch("/api/iml/eshop/preview/exit", { method: "POST" });
    setUser(null);
    setNewProducts([]);
    window.location.href = "/iml/eshop";
  }

  async function dismissNewProducts() {
    if (ackBusy) return;
    setAckBusy(true);
    try {
      const res = await fetch("/api/public/iml-eshop/new-products/ack", {
        method: "POST",
      });
      if (res.ok) setNewProducts([]);
    } finally {
      setAckBusy(false);
    }
  }

  if (isAuthPage) {
    return <>{children}</>;
  }

  const newCount = newProducts.length;
  const newHeading =
    newCount === 1
      ? "Byl zalistován nový produkt"
      : `Byly zalistovány nové produkty (${newCount})`;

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
      {user?.staff_preview ? (
        <div className="border-b border-amber-300 bg-amber-50">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-semibold text-amber-950">
              Náhled správce e-shopu — {user.customer_name}
              <span className="mt-0.5 block text-xs font-normal text-amber-800 sm:mt-0 sm:ml-2 sm:inline">
                Read-only: nelze odeslat objednávku, poptávku ani stornovat.
              </span>
            </p>
            <button
              type="button"
              onClick={() => void exitStaffPreview()}
              className="shrink-0 rounded-md border border-amber-400 bg-white px-3 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-100"
            >
              Ukončit náhled
            </button>
          </div>
        </div>
      ) : null}
      {user && newCount > 0 ? (
        <div className="border-b border-[#E40101]/20 bg-[#E40101]/5">
          <div className="mx-auto flex max-w-6xl items-start gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-[#E40101]">{newHeading}</p>
              <ul className="mt-2 space-y-1.5">
                {newProducts.map((p) => {
                  const code = p.ig_code?.trim() || `ID ${p.id}`;
                  const name =
                    p.client_name?.trim() ||
                    p.ig_short_name?.trim() ||
                    "Produkt";
                  const href = `/public/iml-eshop?q=${encodeURIComponent(
                    p.ig_code?.trim() || String(p.id)
                  )}`;
                  return (
                    <li key={p.id} className="text-sm text-[#303d48]">
                      <Link
                        href={href}
                        className="font-semibold text-[#E40101] hover:underline"
                      >
                        {code}
                      </Link>
                      <span className="text-gray-600"> — {name}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => void dismissNewProducts()}
              disabled={ackBusy}
              className="shrink-0 rounded-md p-1.5 text-gray-500 hover:bg-white/80 hover:text-[#303d48] disabled:opacity-40"
              aria-label="Označit jako přečtené"
              title="Označit jako přečtené"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
