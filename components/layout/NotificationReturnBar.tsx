"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Suspense } from "react";
import {
  APPROVALS_QUEUE_HREF,
  FROM_APPROVALS_VALUE,
  FROM_NOTIFICATIONS_PARAM,
  FROM_NOTIFICATIONS_VALUE,
  isCalendarEventDetailPath,
} from "@/lib/notifications-sync";

function NotificationReturnBarInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const from = searchParams.get(FROM_NOTIFICATIONS_PARAM);
  const fromNotifications = from === FROM_NOTIFICATIONS_VALUE;
  const fromApprovals = from === FROM_APPROVALS_VALUE;

  // Na dashboardu samotném Zpět nedává smysl
  if ((!fromNotifications && !fromApprovals) || pathname === "/") {
    return null;
  }

  const showApprovalsNav =
    isCalendarEventDetailPath(pathname) && (fromNotifications || fromApprovals);

  if (showApprovalsNav) {
    return (
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <Link
          href={APPROVALS_QUEUE_HREF}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-700 hover:text-gray-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Zpět k požadavkům
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-gray-900"
        >
          Zpět na dashboard
        </Link>
      </div>
    );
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

/** Lišta Zpět, když uživatel přišel z notifikace nebo z fronty ke schválení. */
export function NotificationReturnBar() {
  return (
    <Suspense fallback={null}>
      <NotificationReturnBarInner />
    </Suspense>
  );
}
