import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { findSymbol } from "../data/directory";
import { profileLabel } from "../calc/sectors";
import { formatNumber, formatPct, formatTime, tone } from "../lib/format";
import { readFavorites, toggleFavorite } from "../lib/favorites";
import { useMarket } from "../state/useMarket";

export function StockPage() {
  const { ticker = "" } = useParams();
  const entry = findSymbol(ticker);
  const { bundle, rows } = useMarket();
  const row = rows.find((item) => item.ticker === entry?.ticker);
  const [favorites, setFavorites] = useState(readFavorites);

  if (!entry || !row) {
    return (
      <div className="page">
        <h1>Sembol bulunamadı</h1>
        <Link to="/tarama">Taramaya dön</Link>
      </div>
    );
  }

  const bars = bundle?.bars[entry.ticker] ?? [];
  const saved = favorites.includes(entry.ticker);

  return (
    <div className="page">
      <p className="muted">
        <Link to="/tarama">Tarama</Link> / {entry.ticker}
      </p>
      <h1>
        {entry.ticker} <span className="muted">{entry.name}</span>
      </h1>
      <button type="button" className="btn" style={{ width: "fit-content" }} onClick={() => setFavorites(toggleFavorite(entry.ticker))}>
        {saved ? "Favorilerden çıkar" : "Favorilere ekle"}
      </button>
      {row.price == null ? <div className="banner">Bu sembol için lisanslı fiyat yok. Uydurma değer gösterilmez.</div> : null}
      {bundle?.fixture ? <div className="banner">Geliştirme örneği. Bu sayılar piyasa verisi değildir.</div> : null}
      <div className="grid-3">
        <div className="card">
          <div className="muted">Son fiyat</div>
          <div className="num">{formatNumber(row.price)}</div>
        </div>
        <div className="card">
          <div className="muted">Günlük değişim</div>
          <div className={`num ${tone(row.changeDay)}`}>{formatPct(row.changeDay)}</div>
        </div>
        <div className="card">
          <div className="muted">RSI 14</div>
          <div className="num">{formatNumber(row.rsi)}</div>
        </div>
        <div className="card">
          <div className="muted">Göreceli güç 63</div>
          <div className="num">{formatNumber(row.rs63)}</div>
          <p className="muted">RSI değildir. BIST 100'e göre hesaplanır.</p>
        </div>
        <div className="card">
          <div className="muted">52 hafta uzaklık</div>
          <div className="num">{formatNumber(row.week52Distance)}</div>
        </div>
        <div className="card">
          <div className="muted">Profil</div>
          <div>{profileLabel(row.profile)}</div>
          <p className="muted">F/K {formatNumber(row.pe)} · PD/DD {formatNumber(row.pb)} · ROE {formatNumber(row.roe)}</p>
        </div>
      </div>
      <p className="muted">Veri zamanı: {formatTime(bundle?.asOf ?? null)}. Mum sayısı: {bars.length || "yok"}.</p>
      <p className="muted">Yatırım tavsiyesi değildir.</p>
    </div>
  );
}
