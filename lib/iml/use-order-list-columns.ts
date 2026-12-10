"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_VISIBLE_ORDER_LIST_COLUMN_IDS,
  LOCKED_ORDER_LIST_COLUMN_IDS,
  ORDER_LIST_COLUMNS_PREF_KEY,
  ORDER_LIST_COLUMNS_PREF_VERSION,
  ORDER_LIST_COLUMNS_STORAGE_KEY,
  getOrderListColumnMeta,
  parseStoredOrderListColumnPrefs,
  resolveVisibleOrderListColumnIds,
  serializeOrderListColumnPrefs,
  type OrderListColumnId,
  type OrderListColumnMeta,
  type OrderListColumnPrefs,
} from "./order-list-columns";
import { loadUserUiPref, saveUserUiPref } from "@/lib/user-ui-prefs-client";

export type UseOrderListColumnsResult = {
  visibleColumnIds: OrderListColumnId[];
  visibleColumns: OrderListColumnMeta[];
  isColumnVisible: (id: OrderListColumnId) => boolean;
  toggleColumn: (id: OrderListColumnId) => void;
  resetToDefaults: () => void;
  prefs: OrderListColumnPrefs;
  ready: boolean;
};

function persistLocal(ids: OrderListColumnId[]) {
  try {
    localStorage.setItem(
      ORDER_LIST_COLUMNS_STORAGE_KEY,
      serializeOrderListColumnPrefs(ids)
    );
  } catch {
    /* ignore */
  }
}

function persist(ids: OrderListColumnId[]) {
  persistLocal(ids);
  void saveUserUiPref(ORDER_LIST_COLUMNS_PREF_KEY, {
    version: ORDER_LIST_COLUMNS_PREF_VERSION,
    visibleColumnIds: ids,
  });
}

function prefsValueToIds(value: unknown): OrderListColumnId[] | null {
  if (!value) return null;
  if (typeof value === "string") {
    return parseStoredOrderListColumnPrefs(value);
  }
  return parseStoredOrderListColumnPrefs(JSON.stringify(value));
}

export function useOrderListColumns(): UseOrderListColumnsResult {
  const [visibleColumnIds, setVisibleColumnIdsState] = useState<OrderListColumnId[]>(
    DEFAULT_VISIBLE_ORDER_LIST_COLUMN_IDS
  );
  const [ready, setReady] = useState(false);
  const syncDoneRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      let localIds: OrderListColumnId[] | null = null;
      try {
        localIds = parseStoredOrderListColumnPrefs(
          localStorage.getItem(ORDER_LIST_COLUMNS_STORAGE_KEY)
        );
      } catch {
        localIds = null;
      }
      const localResolved = resolveVisibleOrderListColumnIds(
        localIds ?? DEFAULT_VISIBLE_ORDER_LIST_COLUMN_IDS
      );
      if (!cancelled) {
        setVisibleColumnIdsState(localResolved);
        setReady(true);
      }

      if (syncDoneRef.current) return;
      syncDoneRef.current = true;

      const remote = await loadUserUiPref(ORDER_LIST_COLUMNS_PREF_KEY);
      if (cancelled) return;

      const remoteIds = prefsValueToIds(remote);
      if (remoteIds && remoteIds.length > 0) {
        const resolved = resolveVisibleOrderListColumnIds(remoteIds);
        setVisibleColumnIdsState(resolved);
        persistLocal(resolved);
        return;
      }

      if (localIds && localIds.length > 0) {
        void saveUserUiPref(ORDER_LIST_COLUMNS_PREF_KEY, {
          version: ORDER_LIST_COLUMNS_PREF_VERSION,
          visibleColumnIds: localResolved,
        });
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleColumn = useCallback((id: OrderListColumnId) => {
    if (LOCKED_ORDER_LIST_COLUMN_IDS.includes(id)) return;
    setVisibleColumnIdsState((prev) => {
      const has = prev.includes(id);
      const next = has ? prev.filter((x) => x !== id) : [...prev, id];
      const resolved = resolveVisibleOrderListColumnIds(next);
      persist(resolved);
      return resolved;
    });
  }, []);

  const resetToDefaults = useCallback(() => {
    const resolved = resolveVisibleOrderListColumnIds(
      DEFAULT_VISIBLE_ORDER_LIST_COLUMN_IDS
    );
    setVisibleColumnIdsState(resolved);
    persist(resolved);
  }, []);

  const visibleColumns = useMemo(
    () =>
      visibleColumnIds
        .map((id) => getOrderListColumnMeta(id))
        .filter((c): c is OrderListColumnMeta => !!c),
    [visibleColumnIds]
  );

  const isColumnVisible = useCallback(
    (id: OrderListColumnId) => visibleColumnIds.includes(id),
    [visibleColumnIds]
  );

  const prefs = useMemo(
    () => ({
      version: ORDER_LIST_COLUMNS_PREF_VERSION,
      visibleColumnIds: resolveVisibleOrderListColumnIds(visibleColumnIds),
    }),
    [visibleColumnIds]
  );

  return {
    visibleColumnIds,
    visibleColumns,
    isColumnVisible,
    toggleColumn,
    resetToDefaults,
    prefs,
    ready,
  };
}
