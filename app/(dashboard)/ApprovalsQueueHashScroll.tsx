"use client";

import { useEffect } from "react";
import { APPROVALS_QUEUE_HASH } from "@/lib/notifications-sync";

/** Po návratu na /#ke-schvaleni posune pohled na frontu požadavků. */
export function ApprovalsQueueHashScroll() {
  useEffect(() => {
    const scrollToQueue = () => {
      if (window.location.hash !== `#${APPROVALS_QUEUE_HASH}`) return;
      document.getElementById(APPROVALS_QUEUE_HASH)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    };
    scrollToQueue();
    window.addEventListener("hashchange", scrollToQueue);
    return () => window.removeEventListener("hashchange", scrollToQueue);
  }, []);
  return null;
}
