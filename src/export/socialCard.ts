import type { ScreenRow } from "../calc/screen";
import { formatNumber } from "../lib/format";

export type CardSize = "story" | "post" | "square";

const SIZES: Record<CardSize, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  post: { width: 1080, height: 1350 },
  square: { width: 1080, height: 1080 },
};

export function drawScanCard(
  canvas: HTMLCanvasElement,
  size: CardSize,
  title: string,
  rows: ScreenRow[],
  asOf: string | null,
  valueLabel: string,
  valueOf: (row: ScreenRow) => string,
  fixture = false,
) {
  const { width, height } = SIZES[size];
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#090D14";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#3B82F6";
  ctx.fillRect(0, 0, 12, height);
  ctx.fillStyle = "#F1F5F9";
  ctx.font = "600 42px Geist, sans-serif";
  ctx.fillText("BORSA101", 64, 96);
  ctx.font = "600 64px Geist, sans-serif";
  ctx.fillText(title, 64, 190);
  ctx.fillStyle = "#94A3B8";
  ctx.font = "400 28px Geist, sans-serif";
  const date = new Date().toLocaleDateString("tr-TR");
  ctx.fillText(date, 64, 240);
  ctx.fillText(`Veri zamanı: ${asOf ? new Date(asOf).toLocaleString("tr-TR") : "veri yok"}`, 64, 284);
  if (fixture) {
    ctx.fillStyle = "#F5B942";
    ctx.fillText("Geliştirme örneği. Bu sayılar piyasa verisi değildir.", 64, 324);
  }

  const limit = size === "story" ? 12 : size === "post" ? 8 : 6;
  const shown = rows.slice(0, limit);
  ctx.font = "500 32px Geist Mono, monospace";
  shown.forEach((row, index) => {
    const y = 360 + index * 72;
    ctx.fillStyle = "#F1F5F9";
    ctx.fillText(row.ticker, 64, y);
    ctx.fillStyle = "#94A3B8";
    ctx.fillText(row.name.slice(0, 22), 240, y);
    ctx.fillStyle = "#F1F5F9";
    ctx.fillText(`${valueLabel} ${valueOf(row)}`, 680, y);
  });
  if (!shown.length) {
    ctx.fillStyle = "#94A3B8";
    ctx.fillText("Eşleşen hisse yok veya veri bağlı değil.", 64, 380);
  }

  ctx.fillStyle = "#94A3B8";
  ctx.font = "400 26px Geist, sans-serif";
  ctx.fillText("borsa101.com", 64, height - 140);
  ctx.fillText("@trading_can", 64, height - 100);
  ctx.fillStyle = "#F5B942";
  ctx.fillText("Yatırım tavsiyesi değildir", 64, height - 56);
}

export function downloadCanvas(canvas: HTMLCanvasElement, filename: string) {
  const link = document.createElement("a");
  link.download = filename;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

export function scanValue(id: string, row: ScreenRow): { label: string; value: string } {
  if (id === "goreceli-guc") return { label: "RS", value: formatNumber(row.rs63) };
  if (id === "hacimli-kirilim") return { label: "Hacim", value: formatNumber(row.relativeVolume) };
  return { label: "Uzaklık", value: formatNumber(row.week52Distance) };
}
