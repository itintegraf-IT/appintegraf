"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, Calendar, ChevronDown } from "lucide-react";
import { NotificationLink } from "./NotificationLink";
import {
  splitNotificationsByGroup,
  type GroupableNotification,
} from "@/lib/notification-groups";
import { subscribeNotificationsChanged } from "@/lib/notifications-sync";

type Props = {
  calendar: GroupableNotification[];
  app: GroupableNotification[];
};

function toClientNotification(n: GroupableNotification): GroupableNotification {
  return {
    ...n,
    read_at: n.read_at ? new Date(n.read_at) : null,
    created_at: new Date(n.created_at),
  };
}

function NotificationGroup({
  title,
  icon: Icon,
  items,
  defaultOpen,
  onOpened,
}: {
  title: string;
  icon: typeof Bell;
  items: GroupableNotification[];
  defaultOpen: boolean;
  onOpened: (id: number) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);

  if (items.length === 0) return null;

  return (
    <div className="rounded-lg border border-gray-200">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-semibold text-gray-800 hover:bg-gray-50"
        aria-expanded={open}
      >
        <Icon className="h-4 w-4 shrink-0 text-gray-500" />
        <span className="flex-1">
          {title} ({items.length})
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="space-y-2 border-t border-gray-100 px-3 pb-3 pt-2">
          {items.map((n) => (
            <NotificationLink
              key={n.id}
              id={n.id}
              title={n.title}
              message={n.message}
              link={n.link}
              readAt={n.read_at}
              createdAt={n.created_at}
              type={n.type}
              onOpened={onOpened}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function DashboardNotifications({ calendar, app }: Props) {
  const [items, setItems] = useState<GroupableNotification[]>(() =>
    [...calendar, ...app].map(toClientNotification)
  );

  const removeLocal = useCallback((id: number) => {
    setItems((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const refetch = useCallback(() => {
    fetch("/api/notifications?unread=true")
      .then((r) => r.json())
      .then((data) => {
        const list = (data.notifications ?? []) as Array<{
          id: number;
          title: string;
          message: string | null;
          type?: string | null;
          link: string | null;
          read_at: string | null;
          created_at: string;
        }>;
        setItems(
          list.map((n) =>
            toClientNotification({
              id: n.id,
              title: n.title,
              message: n.message,
              type: n.type,
              link: n.link,
              read_at: n.read_at ? new Date(n.read_at) : null,
              created_at: new Date(n.created_at),
            })
          )
        );
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    return subscribeNotificationsChanged((detail) => {
      if (detail.id != null) {
        removeLocal(detail.id);
      } else {
        refetch();
      }
    });
  }, [removeLocal, refetch]);

  const { calendar: calendarItems, app: appItems } = splitNotificationsByGroup(items);
  const total = calendarItems.length + appItems.length;
  if (total === 0) return null;

  const calendarOpen = calendarItems.length > 0;
  const appOpen = appItems.length <= 3 || calendarItems.length === 0;

  return (
    <div className="mb-8 rounded-xl border border-gray-200 bg-white p-6 shadow-elevated">
      <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-gray-900">
        <Bell className="h-5 w-5 text-gray-600" />
        Notifikace ({total})
      </h2>
      <div className="space-y-3">
        <NotificationGroup
          title="Kalendář"
          icon={Calendar}
          items={calendarItems}
          defaultOpen={calendarOpen}
          onOpened={removeLocal}
        />
        <NotificationGroup
          title="Aplikace"
          icon={Bell}
          items={appItems}
          defaultOpen={appOpen}
          onOpened={removeLocal}
        />
      </div>
    </div>
  );
}
