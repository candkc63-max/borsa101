import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { SCANS } from "../calc/screen";
import { DIRECTORY } from "../data/directory";
import { readFavorites } from "../lib/favorites";
import { formatNumber, formatTime } from "../lib/format";
import { foldSearch } from "../lib/search";
import { useMarket } from "../state/useMarket";

export function SimplePage({ kind }: { kind: "markets" | "tools" | "academy" | "about" | "search" | "favorites" }) {
  const { loading, error, bundle, rows } = useMarket();
  const [params] = useSearchParams();
  const urlQuery = params.get("q") ?? "";
  const [query, setQuery] = useState(urlQuery);
  const [seenQuery, setSeenQuery] = useState(urlQuery);
  const favorites = readFavorites();

  if (urlQuery !== seenQuery) {
    setSeenQuery(urlQuery);
    setQuery(urlQuery);
  }

  const results = useMemo(() => {
    const words = foldSearch(query);
    if (!words) return DIRECTORY;
    return DIRECTORY.filter((item) => foldSearch(`${item.ticker} ${item.name}`).includes(words));
  }, [query]);

  if (kind === "markets") {
    const priced = rows.filter((row) => row.price != null);
    const status = loading ? "Yükleniyor" : error ?? bundle?.providers.market.note ?? "Veri durumu alınamadı.";
    return (
      <div className="page">
        <h1>Piyasalar</h1>
        <div className="banner">{status}</div>
        <p className="muted">Güncelleme: {formatTime(bundle?.asOf ?? null)}. BIST 100 seviyesi, doğrulanmış endeks serisi olmadan gösterilmez.</p>
        <p>Fiyatı olan sembol: {priced.length} / {rows.length}</p>
        {bundle?.indexBars?.length ? <p>BIST 100 örnek seri uzunluğu: {bundle.indexBars.length}. Bu seri piyasa verisi değildir.</p> : <p>BIST 100 serisi yok.</p>}
      </div>
    );
  }

  if (kind === "tools") {
    return (
      <div className="page">
        <h1>Araçlar</h1>
        <div className="grid-2">
          <Link className="card" to="/tarama">Hisse tarama</Link>
          <Link className="card" to="/goreceli-guc">Göreceli güç</Link>
          {SCANS.map((scan) => (
            <Link key={scan.id} className="card" to={`/tarama/${scan.id}`}>{scan.title}</Link>
          ))}
        </div>
      </div>
    );
  }

  if (kind === "academy") {
    return (
      <div className="page">
        <h1>Borsa Akademi</h1>
        <div className="card">
          <h2>Göreceli güç ve RSI</h2>
          <p>RSI, fiyatın kendi içindeki yükseliş ve düşüş hızını ölçer. Göreceli güç, hisseyi BIST 100 ile karşılaştırır. İkisi aynı şey değildir.</p>
        </div>
        <div className="card">
          <h2>Tarama sonucu</h2>
          <p>Bir tarama listesi alım veya satım önerisi değildir. Eksik veri, koşulu sağlamış sayılmaz.</p>
        </div>
      </div>
    );
  }

  if (kind === "about") {
    return (
      <div className="page">
        <h1>Hakkımızda</h1>
        <p>BORSA101, Borsa İstanbul hisseleri için ücretsiz analiz ve tarama aracıdır. Hazırlayan: Trading Can.</p>
        <p>Yatırım tavsiyesi değildir. Lisanslı veri bağlanmadan fiyat yayımlanmaz.</p>
      </div>
    );
  }

  if (kind === "favorites") {
    const saved = rows.filter((row) => favorites.includes(row.ticker));
    return (
      <div className="page">
        <h1>Favoriler</h1>
        <p className="muted">Favoriler bu tarayıcıda saklanır. Üyelik sonraki fazdadır.</p>
        {!saved.length ? <p>Henüz favori yok.</p> : null}
        <ul>
          {saved.map((row) => (
            <li key={row.ticker}>
              <Link to={`/hisse/${row.ticker}`}>{row.ticker}</Link> {row.name} · {formatNumber(row.price)}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="page">
      <h1>Ara</h1>
      <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Sembol veya şirket" placeholder="THYAO" />
      <ul>
        {results.map((item) => (
          <li key={item.ticker}>
            <Link to={`/hisse/${item.ticker}`}>{item.ticker}</Link> {item.name}
          </li>
        ))}
      </ul>
      {!results.length ? <p>Eşleşen sembol yok.</p> : null}
    </div>
  );
}
