import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, ChartLine, ScanSearch } from "lucide-react";

const EagleHero = lazy(() => import("../eagle/EagleHero").then((mod) => ({ default: mod.EagleHero })));
import { SiteNav } from "../components/SiteNav";
import { SCANS } from "../calc/screen";
import { useMarket } from "../state/useMarket";
import { formatTime } from "../lib/format";

export function HomePage({ onTheme }: { onTheme: () => void }) {
  const [scroll, setScroll] = useState(0);
  const { loading, error, bundle, rows } = useMarket();
  const priced = rows.filter((row) => row.price != null).length;

  useEffect(() => {
    const onScroll = () => {
      const hero = Math.max(1, window.innerHeight);
      setScroll(Math.min(1, window.scrollY / hero));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      <a className="skip" href="#piyasa">
        İçeriğe geç
      </a>
      <SiteNav scrolled={scroll > 0.08} onTheme={onTheme} />
      <section className="hero" aria-label="Karşılama">
        <Suspense fallback={null}>
          <EagleHero scroll={scroll} />
        </Suspense>
        <div className="hero-shade" />
        <div
          className="hero-copy"
          style={{
            opacity: Math.max(0, 1 - scroll / 0.022),
          }}
        >
          <p className="eyebrow">ÜCRETSİZ FİNANSAL ANALİZ PLATFORMU</p>
          <h1>
            <span>Piyasayı</span>
            <span className="ice">Yukarıdan Gör.</span>
          </h1>
          <p className="hero-sub">
            Borsa İstanbul'daki hisseleri analiz et, kendi kriterlerinle tara ve veriye dayalı kararlar al. Tamamen ücretsiz.
          </p>
          <div className="hero-actions">
            <Link to="/tarama" className="btn btn-primary">
              Hisseleri Keşfet
            </Link>
            <a href="#nasil" className="btn btn-ghost">
              Nasıl Çalışır?
            </a>
          </div>
        </div>
        <div className="hero-side">
          <div>
            <ChartLine size={16} /> Teknik Analiz
          </div>
          <div>
            <Activity size={16} /> Temel Analiz
          </div>
          <div>
            <ScanSearch size={16} /> Akıllı Tarama
          </div>
        </div>
        <div className="hero-bottom">
          <a className="scroll-hint" href="#piyasa">
            <span className="mouse" aria-hidden="true" />
            AŞAĞI KAYDIR
          </a>
          <span>BY TRADING CAN</span>
        </div>
      </section>

      <div className="home-rest">
        <section id="piyasa" className="card">
          <h2 className="section-title">Piyasa özeti</h2>
          <p className="muted">
            {loading ? "Veri durumu yükleniyor." : error ?? bundle?.providers.market.note ?? "Veri durumu alınamadı."} Fiyatı olan sembol: {priced}. Güncelleme: {formatTime(bundle?.asOf ?? null)}.
          </p>
          {bundle?.fixture ? <p className="banner">Geliştirme örneği açık. Bu sayılar piyasa verisi değildir.</p> : null}
        </section>

        <section>
          <h2 className="section-title">Hazır taramalar</h2>
          <div className="grid-3">
            {SCANS.map((scan) => (
              <Link key={scan.id} to={`/tarama/${scan.id}`} className="card">
                <h3>{scan.title}</h3>
                <p className="muted">{scan.summary}</p>
              </Link>
            ))}
          </div>
        </section>

        <section className="card">
          <h2 className="section-title">Göreceli güç</h2>
          <p>
            Göreceli güç, hissenin BIST 100'e göre performansıdır. RSI değildir. Formül: RS(n) = (Hisse_t / Hisse_t-n) / (BIST100_t / BIST100_t-n) - 1.
          </p>
          <Link to="/goreceli-guc" className="btn">
            Göreceli gücü aç
          </Link>
        </section>

        <section className="card">
          <h2 className="section-title">Isı haritası</h2>
          <p className="muted">Isı haritası sonraki fazda. Doğrulanmış sektör ve fiyat verisi olmadan kutu üretilmez.</p>
        </section>

        <section id="nasil">
          <h2 className="section-title">Finansal araçlar</h2>
          <div className="grid-3">
            <Link to="/tarama" className="card">
              <h3>Hisse tarama</h3>
              <p className="muted">Kendi kriterlerinle filtrele. Eksik veri sıfır sayılmaz.</p>
            </Link>
            <Link to="/goreceli-guc" className="card">
              <h3>Göreceli güç</h3>
              <p className="muted">BIST 100 karşılaştırması, formülü açık.</p>
            </Link>
            <Link to="/hisse/THYAO" className="card">
              <h3>Hisse sayfası</h3>
              <p className="muted">Sembol sayfası. Veri yoksa boş durum gösterilir.</p>
            </Link>
          </div>
        </section>

        <section className="card">
          <h2 className="section-title">Borsa Akademi</h2>
          <p className="muted">Tarama bir kâr yöntemi değildir. Akademi içerikleri sonraki fazda genişler.</p>
          <Link to="/akademi" className="btn">
            Akademiye git
          </Link>
        </section>
      </div>
      <footer className="footer">
        <span>BORSA101</span>
        <span>Yatırım tavsiyesi değildir.</span>
        <span>borsa101.com · @trading_can</span>
      </footer>
      <nav className="mobile-nav" aria-label="Mobil gezinme">
        <Link to="/piyasalar">Piyasa</Link>
        <Link to="/tarama">Tarama</Link>
        <Link to="/ara">Ara</Link>
        <Link to="/favoriler">Favoriler</Link>
        <Link to="/hakkimizda">Menü</Link>
      </nav>
    </>
  );
}
