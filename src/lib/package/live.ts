"use client";

import { useEffect, useState } from "react";
import { catalogue, type PackageConcept } from "@/data/pricing";
import { call } from "@/lib/account/api";

const KEY = "bcp-live-packages-v1";
const BUNDLED = catalogue.packages.slice();
let fetched = false;

function apply(list: PackageConcept[]) {
  // in place, so the chat assistant and engine (which import `catalogue`) see the same list
  catalogue.packages.splice(0, catalogue.packages.length, ...list);
}

/** Packages as managed in the admin panel. Renders the bundled list first, then swaps in the live list when it loads. */
export function useLivePackages(): PackageConcept[] {
  const [list, setList] = useState<PackageConcept[]>(() => catalogue.packages.slice());
  useEffect(() => {
    let alive = true;
    try {
      const c = sessionStorage.getItem(KEY);
      if (c) { const l = JSON.parse(c) as PackageConcept[]; if (Array.isArray(l) && l.length) { apply(l); setList(l); } }
    } catch { /* ignore */ }
    if (fetched) return;
    fetched = true;
    call<{ packages: PackageConcept[] | null }>("catalog.get", {})
      .then((d) => {
        if (!alive || !Array.isArray(d.packages)) return;
        const l = d.packages.length ? d.packages : BUNDLED;
        apply(l);
        setList(l);
        try { sessionStorage.setItem(KEY, JSON.stringify(l)); } catch { /* ignore */ }
      })
      .catch(() => { fetched = false; });
    return () => { alive = false; };
  }, []);
  return list;
}
