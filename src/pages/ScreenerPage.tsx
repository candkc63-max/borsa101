import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { applyFilters, EMPTY_FILTERS, type ScreenFilters } from "../calc/screen";
import { profileLabel, ratioAllowed } from "../calc/sectors";
import { formatNumber, formatPct, tone } from "../lib/format";
import { useMarket } from "../state/useMarket";

function parse(value: string): number | null {
  if (!value.trim()) return null;
  const number = Number(value.replace(",", "."));
  return Number.isFinite(number) ? number : null;
}

export function ScreenerPage() {
  const { loading, error, bundle, rows } = useMarket();
  const [filters, setFilters] = useState<ScreenFilters>(EMPTY_FILTERS);
  const [priceMin, setPriceMin] = useState("");
  const [rsiMin, setRsiMin] = useState("");
  const [search, setSearch] = useState("");
  const hasBars = Boolean(bundle && Object.keys(bundle.bars).length);
  const hasQuotes = Boolean(bundle?.quotes.some((quote) => quote.price != null));
  const visible = useMemo(() => applyFilters(rows, { ...filters, search, priceMin: parse(priceMin), rsiMin: parse(rsiMin) }), [rows, filters, search, priceMin, rsiMin]);

  return (
    <div className="page">
      <h1>Hisse tarama</h1>
      <p className="muted">Sembol dizini tam BIST evreni değildir. BIST 100 ve BIST 50 listesi doğrulanmış kaynak olmadığı için kapalıdır.</p>
      {bundle ? <div className="banner">{bundle.providers.market.note}</div> : null}
      {error ? <div className="banner">{error}</div> : null}
      {loading ? <p>Yükleniyor</p> : null}
      <div className="filters">
        <label>
          Ara
          <input value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <label>
          Fiyat en az
          <input value={priceMin} onChange={(event) => setPriceMin(event.target.value)} disabled={!hasQuotes} />
        </label>
        <label>
          RSI en az
          <input value={rsiMin} onChange={(event) => setRsiMin(event.target.value)} disabled={!hasBars} />
        </label>
        <label>
          F/K en çok
          <input
            disabled={!bundle || !Object.values(bundle.fundamentals).some((item) => ratioAllowed(item.profile, "pe") && item.pe != null)}
            onChange={(event) => setFilters((current) => ({ ...current, peMax: parse(event.target.value) }))}
          />
        </label>
        <label>
          BIST 100
          <select disabled aria-label="BIST 100 üyeliği">
            <option>Kaynak yok</option>
          </select>
        </label>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Sembol</th>
              <th>Şirket</th>
              <th className="right">Fiyat</th>
              <th className="right">Günlük</th>
              <th className="right">RSI</th>
              <th className="right">52h uzaklık</th>
              <th>Profil</th>
              <th>Durum</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.ticker}>
                <td>
                  <Link to={`/hisse/${row.ticker}`}>{row.ticker}</Link>
                </td>
                <td>{row.name}</td>
                <td className="right num">{formatNumber(row.price)}</td>
                <td className={`right num ${tone(row.changeDay)}`}>{formatPct(row.changeDay)}</td>
                <td className="right num">{formatNumber(row.rsi)}</td>
                <td className="right num">{formatNumber(row.week52Distance)}</td>
                <td>{profileLabel(row.profile)}</td>
                <td>{row.state === "unavailable" ? "Veri yok" : row.state === "delayed" ? "Gecikmeli" : row.state}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!visible.length ? <p className="muted">Eşleşen hisse yok.</p> : null}
    </div>
  );
}
