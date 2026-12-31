import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { BrandMark } from "./Brand";

const LINKS = [
  { to: "/", label: "Ana Sayfa" },
  { to: "/tarama", label: "Hisse Tarama" },
  { to: "/piyasalar", label: "Piyasalar" },
  { to: "/araclar", label: "Araçlar" },
  { to: "/akademi", label: "Akademi" },
  { to: "/hakkimizda", label: "Hakkımızda" },
];

export function SiteNav({ scrolled, onTheme }: { scrolled: boolean; onTheme: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <header className={`site-nav ${scrolled ? "scrolled" : ""}`}>
      <Link to="/" className="brand" aria-label="BORSA101 ana sayfa">
        <BrandMark />
        BORSA101
      </Link>
      <nav className="nav-links" aria-label="Ana menü">
        {LINKS.map((link) => (
          <NavLink key={link.to} to={link.to} end={link.to === "/"}>
            {link.label}
          </NavLink>
        ))}
      </nav>
      <div className="nav-right">
        <button type="button" className="theme-toggle" onClick={onTheme} aria-label="Temayı değiştir">
          Tema
        </button>
        <Link to="/tarama" className="btn btn-ghost nav-cta">
          Ücretsiz Başla
        </Link>
        <button type="button" className="menu-btn" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          Menü
        </button>
      </div>
      {open ? (
        <nav className="card" style={{ gridColumn: "1 / -1" }} aria-label="Mobil menü">
          {LINKS.map((link) => (
            <div key={link.to}>
              <NavLink to={link.to} onClick={() => setOpen(false)}>
                {link.label}
              </NavLink>
            </div>
          ))}
        </nav>
      ) : null}
    </header>
  );
}
