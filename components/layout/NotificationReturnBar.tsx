"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Suspense } from "react";
import {
  FROM_NOTIFICATIONS_PARAM,
  FROM_NOTIFICATIONS_VALUE,
} from "@/lib/notifications-sync";

function NotificationReturnBarInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const fromNotifications =
    searchParams.get(FROM_NOTIFICATIONS_PARAM) === FROM_NOTIFICATIONS_VALUE;

  // Na dashboardu samotném Zpět nedává smysl
  if (!fromNotifications || pathname === "/") {
    return null;
  }

  return (
    <div className="mb-4 print:hidden">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-700 hover:text-gray-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Zpět
      </Link>
    </div>
  );
}

/** Lišta Zpět na dashboard, když uživatel přišel z notifikace (?from=notifications). */
export function NotificationReturnBar() {
  return (
    <Suspense fallback={null}>
      <NotificationReturnBarInner />
    </Suspense>
  );
}