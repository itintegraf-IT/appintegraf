/** Client-side sync mezi zvonečkem a dashboardem po mark-read / změně seznamu. */

export const NOTIFICATIONS_CHANGED_EVENT = "igis:notifications-changed";

export const FROM_NOTIFICATIONS_PARAM = "from";
export const FROM_NOTIFICATIONS_VALUE = "notifications";
export const FROM_APPROVALS_VALUE = "approvals";

/** Kotva sekce Události ke schválení na dashboardu. */
export const APPROVALS_QUEUE_HASH = "ke-schvaleni";
export const APPROVALS_QUEUE_HREF = `/#${APPROVALS_QUEUE_HASH}`;

export type NotificationsChangedDetail = {
  id?: number;
};

export function emitNotificationsChanged(detail?: NotificationsChangedDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(NOTIFICATIONS_CHANGED_EVENT, { detail: detail ?? {} })
  );
}

export function subscribeNotificationsChanged(
  callback: (detail: NotificationsChangedDetail) => void
): () => void {
  if (typeof window === "undefined") return () => {};

  const handler = (event: Event) => {
    const detail = (event as CustomEvent<NotificationsChangedDetail>).detail ?? {};
    callback(detail);
  };

  window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, handler);
  return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, handler);
}

/** Označí notifikaci jako přečtenou a vysílá sync event. */
export async function markNotificationRead(id: number): Promise<boolean> {
  const res = await fetch(`/api/notifications/${id}/read`, { method: "PATCH" });
  if (!res.ok) return false;
  emitNotificationsChanged({ id });
  return true;
}

function withFromParam(link: string | null | undefined, fromValue: string): string {
  const href = link && link !== "#" ? link : "/";
  try {
    const url = new URL(href, "http://local.invalid");
    url.searchParams.set(FROM_NOTIFICATIONS_PARAM, fromValue);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    const sep = href.includes("?") ? "&" : "?";
    return `${href}${sep}${FROM_NOTIFICATIONS_PARAM}=${fromValue}`;
  }
}

/** Připojí ?from=notifications (nebo &from=…) k cíli notifikace. */
export function withFromNotifications(link: string | null | undefined): string {
  return withFromParam(link, FROM_NOTIFICATIONS_VALUE);
}

/** Připojí ?from=approvals k detailu události z fronty ke schválení. */
export function withFromApprovals(link: string | null | undefined): string {
  return withFromParam(link, FROM_APPROVALS_VALUE);
}

/** Příchod z notifikací nebo z fronty ke schválení – po rozhodnutí se vracet k požadavkům. */
export function shouldReturnToApprovalsQueue(from: string | null | undefined): boolean {
  return from === FROM_NOTIFICATIONS_VALUE || from === FROM_APPROVALS_VALUE;
}

/** Detail kalendářové události `/calendar/123`, ne podstránky. */
export function isCalendarEventDetailPath(pathname: string): boolean {
  return /^\/calendar\/\d+$/.test(pathname);
}
