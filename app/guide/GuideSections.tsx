"use client";

import { useEffect } from "react";
import type { ReactNode } from "react";

/** Open a collapsed section when its table-of-contents anchor is followed. */
export default function GuideSections({ children }: { children: ReactNode }) {
  useEffect(() => {
    const reveal = () => {
      const target = document.getElementById(window.location.hash.slice(1));
      if (target instanceof HTMLDetailsElement) {
        target.open = true;
        target.scrollIntoView({ block: "start" });
      }
    };
    const revealOnClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
      if (link instanceof HTMLAnchorElement) {
        const target = document.getElementById(link.hash.slice(1));
        if (target instanceof HTMLDetailsElement) target.open = true;
      }
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    document.addEventListener("click", revealOnClick);
    return () => {
      window.removeEventListener("hashchange", reveal);
      document.removeEventListener("click", revealOnClick);
    };
  }, []);
  return <div className="min-w-0 space-y-3">{children}</div>;
}
