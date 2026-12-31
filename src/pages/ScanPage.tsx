import { useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { runScan, SCANS, type ScanId } from "../calc/screen";
import { downloadCanvas, drawScanCard, scanValue, type CardSize } from "../export/socialCard";
import { formatNumber } from "../lib/format";
import { useMarket } from "../state/useMarket";

function isScan(value: string | undefined): value is ScanId {
  return value === "goreceli-guc" || value === "hacimli-kirilim" || value === "52-haftalik-zirve";
}

export function ScanPage({ forced }: { forced?: ScanId }) {
  const params = useParams();
  const id = forced ?? params.scanId;
  const scan = SCANS.find((item) => item.id === id);
  const { loading, error, bundle, rows } = useMarket();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<CardSize>("square");
  const matched = useMemo(() => (isScan(id) ? runScan(id, rows) : []), [id, rows]);

  if (!scan || !isScan(id)) {
    return (
      <div className="page">
        <h1>Tarama bulunamadı</h1>
        <Link to="/tarama">Taramaya dön</Link>
      </div>
    );
  }

  const ready =
    id === "goreceli-guc"
      ? Boolean(bundle?.indexBars?.length && Object.keys(bundle.bars).length)
      : Boolean(bundle && Object.keys(bundle.bars).length);

  return (
    <div className="page">
      <h1>{scan.title}</h1>
      <p>{scan.summary}</p>
      <div className="banner">
        <strong>Formül.</strong> {scan.formula}
      </div>
      <p className="muted">Gerekli veri: {scan.needs} Bu liste bir kâr yöntemi veya alım önerisi değildir.</p>
      {loading ? <p>Yükleniyor</p> : null}
      {error ? <div className="banner">{error}</div> : null}
      {!loading && !ready ? <div className="banner">Bu tarama için doğrulanmış veri yok. Sonuç üretilmedi.</div> : null}
      {bundle?.fixture ? <div className="banner">Geliştirme örneği. Bu sayılar piyasa verisi değildir.</div> : null}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Sembol</th>
              <th>Şirket</th>
              <th className="right">Fiyat</th>
              <th className="right">{id === "goreceli-guc" ? "RS 63" : id === "hacimli-kirilim" ? "Göreceli hacim" : "52h uzaklık %"}</th>
            </tr>
          </thead>
          <tbody>
            {(ready ? matched : []).map((row) => (
              <tr key={row.ticker}>
                <td>
                  <Link to={`/hisse/${row.ticker}`}>{row.ticker}</Link>
                </td>
                <td>{row.name}</td>
                <td className="right num">{formatNumber(row.price)}</td>
                <td className="right num">{formatNumber(id === "goreceli-guc" ? row.rs63 : id === "hacimli-kirilim" ? row.relativeVolume : row.week52Distance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ready && !matched.length ? <p className="muted">Koşula uyan hisse yok.</p> : null}
      <div className="filters">
        <label>
          Görsel boyutu
          <select value={size} onChange={(event) => setSize(event.target.value as CardSize)}>
            <option value="story">Story 1080×1920</option>
            <option value="post">Gönderi 1080×1350</option>
            <option value="square">Kare 1080×1080</option>
          </select>
        </label>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const canvas = canvasRef.current;
            if (!canvas) return;
            const sample = matched[0];
            const meta = sample ? scanValue(id, sample) : { label: "Değer", value: "—" };
            drawScanCard(
              canvas,
              size,
              scan.title,
              ready ? matched : [],
              bundle?.asOf ?? null,
              meta.label,
              (row) => scanValue(id, row).value,
              Boolean(bundle?.fixture),
            );
            downloadCanvas(canvas, `borsa101-${id}-${size}.png`);
          }}
        >
          Görseli indir
        </button>
      </div>
      <canvas ref={canvasRef} hidden />
      <button
        type="button"
        className="btn"
        onClick={() => {
          void navigator.clipboard.writeText(window.location.href);
        }}
      >
        Bağlantıyı kopyala
      </button>
    </div>
  );
}
