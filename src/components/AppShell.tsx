import { useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { ChartNoAxesCombined, Menu, Search, Star, LayoutGrid } from "lucide-react";
import { BrandMark } from "./Brand";
import { useMarket } from "../state/useMarket";
import { formatTime } from "../lib/format";

const SIDE = [
  { to: "/piyasalar", label: "Piyasa" },
  { to: "/tarama", label: "Hisse tarama" },
  { to: "/goreceli-guc", label: "Göreceli güç" },
  { to: "/ara", label: "Ara" },
  { to: "/favoriler", label: "Favoriler" },
];

export function AppShell({ children, onTheme }: { children: ReactNode; onTheme: () => void }) {
  const [collapsed, setCollapsed] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { bundle } = useMarket();
  const status = bundle?.providers.market.label ?? "Veri bekleniyor";
  const updated = formatTime(bundle?.asOf ?? null);

  return (
    <div className={`app-shell ${collapsed ? "collapsed" : ""}`}>
      <aside className="sidebar">
        <NavLink to="/" className="brand" style={{ marginBottom: 16 }}>
          <BrandMark />
          {collapsed ? "" : "BORSA101"}
        </NavLink>
        <button type="button" className="linkish" onClick={() => setCollapsed((value) => !value)}>
          {collapsed ? "Aç" : "Daralt"}
        </button>
        {SIDE.map((item) => (
          <NavLink key={item.to} to={item.to}>
            {collapsed ? item.label.slice(0, 1) : item.label}
          </NavLink>
        ))}
      </aside>
      <div className="app-main">
        <div className="app-top">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              navigate(`/ara?q=${encodeURIComponent(query.trim())}`);
            }}
          >
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Hisse ara"
              aria-label="Hisse ara"
            />
          </form>
          <div className="muted" style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <span>Piyasa: {status}</span>
            <span>Güncelleme: {updated}</span>
            <span>Bildirim yok</span>
            <button type="button" className="btn" onClick={onTheme}>
              Tema
            </button>
            <NavLink to="/tarama" className="btn btn-primary">
              Ücretsiz Başla
            </NavLink>
          </div>
        </div>
        {children}
      </div>
      <nav className="mobile-nav" aria-label="Mobil gezinme">
        <NavLink to="/piyasalar">
          <ChartNoAxesCombined size={18} />
          Piyasa
        </NavLink>
        <NavLink to="/tarama">
          <LayoutGrid size={18} />
          Tarama
        </NavLink>
        <NavLink to="/ara">
          <Search size={18} />
          Ara
        </NavLink>
        <NavLink to="/favoriler">
          <Star size={18} />
          Favoriler
        </NavLink>
        <NavLink to="/hakkimizda">
          <Menu size={18} />
          Menü
        </NavLink>
      </nav>
    </div>
  );
}
