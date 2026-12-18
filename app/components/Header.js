"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Overview" },
  { href: "/merchant", label: "Merchant" },
  { href: "/lender", label: "Lender" },
  { href: "/judge", label: "Judge" },
  { href: "/proof", label: "Proof" },
];

export default function Header({ explorer }) {
  const pathname = usePathname();
  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link href="/" className="brand" aria-label="Restock overview">
          <span className="brand-mark">R</span>
          <span className="brand-text">Restock</span>
          <span className="brand-tag">testnet</span>
        </Link>
        <nav className="nav" aria-label="Primary">
          {LINKS.map((l) => {
            const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
            return (
              <Link key={l.href} href={l.href} className={active ? "active" : undefined}>
                {l.label}
              </Link>
            );
          })}
        </nav>
        <a className="net-pill" href={explorer} target="_blank" rel="noreferrer">
          <span className="dot" /> Stellar testnet
        </a>
      </div>
    </header>
  );
}
