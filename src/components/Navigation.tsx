"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLang } from "@/lib/i18n";

export const NAV = [
  { href: "/", label: "Home" },
  { href: "/collections/", label: "Work" },
  { href: "/about/", label: "About" },
  { href: "/build-your-package/", label: "Build Your Package" },
  { href: "/account/", label: "Customer Login" },
];

export const isActive = (path: string, href: string) =>
  href === "/" ? path === "/" : path.startsWith(href.replace(/\/$/, "")) || (href === "/collections/" && path.startsWith("/products"));

export function NavLink({ href, label }: { href: string; label: string }) {
  const path = usePathname();
  const { t } = useLang();
  const active = isActive(path, href);
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className="group relative py-1.5 text-[13px] uppercase tracking-label">
      {t(label)}
      <span
        className={`absolute -bottom-0.5 left-0 h-px w-full origin-left bg-flame transition-transform duration-500 ease-soft ${
          active ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100"
        }`}
      />
    </Link>
  );
}

export default function Navigation() {
  const { t } = useLang();
  return (
    <nav aria-label={t("Primary")} className="hidden items-center gap-10 xl:flex">
      {NAV.map((n) => (
        <NavLink key={n.href} {...n} />
      ))}
    </nav>
  );
}
