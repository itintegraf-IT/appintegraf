/** Client-side sync mezi zvonečkem a dashboardem po mark-read / změně seznamu. */

export const NOTIFICATIONS_CHANGED_EVENT = "igis:notifications-changed";

export const FROM_NOTIFICATIONS_PARAM = "from";
export const FROM_NOTIFICATIONS_VALUE = "notifications";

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

/** Připojí ?from=notifications (nebo &from=…) k cíli notifikace. */
export function withFromNotifications(link: string | null | undefined): string {
  const href = link && link !== "#" ? link : "/";
  try {
    const url = new URL(href, "http://local.invalid");
    url.searchParams.set(FROM_NOTIFICATIONS_PARAM, FROM_NOTIFICATIONS_VALUE);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    const sep = href.includes("?") ? "&" : "?";
    return `${href}${sep}${FROM_NOTIFICATIONS_PARAM}=${FROM_NOTIFICATIONS_VALUE}`;
  }
}
