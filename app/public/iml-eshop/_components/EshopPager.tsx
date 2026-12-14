"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  ESHOP_PER_PAGE_OPTIONS,
  type EshopPerPage,
  parseEshopPerPage,
} from "../_lib/pagination";

export function EshopPager({
  page,
  pageCount,
  perPage,
  total,
  pageSize,
  skip,
  onPage,
  onPerPage,
}: {
  page: number;
  pageCount: number;
  perPage: EshopPerPage;
  total: number;
  pageSize: number;
  skip: number;
  onPage: (p: number) => void;
  onPerPage: (v: EshopPerPage) => void;
}) {
  if (total <= 0) return null;
  const from = skip + 1;
  const to = skip + pageSize;
  const showNav = perPage !== "all" && pageCount > 1;

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-gray-500 sm:text-sm">
        {perPage === "all"
          ? `Zobrazeno ${pageSize} z ${total}`
          : `Zobrazeno ${from}–${to} z ${total}`}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs text-gray-600">
          Na stránku
          <select
            value={String(perPage)}
            onChange={(e) => {
              const parsed = parseEshopPerPage(e.target.value);
              if (parsed != null) onPerPage(parsed);
            }}
            className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm"
          >
            {ESHOP_PER_PAGE_OPTIONS.map((opt) => (
              <option key={String(opt)} value={String(opt)}>
                {opt === "all" ? "Vše" : opt}
              </option>
            ))}
          </select>
        </label>
        {showNav ? (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPage(page - 1)}
              className="inline-flex items-center gap-0.5 rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm disabled:opacity-40"
              aria-label="Předchozí stránka"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[4.5rem] text-center text-sm text-[#303d48]">
              {page} / {pageCount}
            </span>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => onPage(page + 1)}
              className="inline-flex items-center gap-0.5 rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm disabled:opacity-40"
              aria-label="Další stránka"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
