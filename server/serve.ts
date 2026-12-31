import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { extname, resolve, sep } from "node:path";
import { handleApi } from "./api.ts";

process.env.NODE_ENV = "production";

const dist = resolve(process.cwd(), "dist");
const port = Number(process.env.PORT ?? 4173);

const TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".glb": "model/gltf-binary",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function decodePath(urlPath: string): string | null {
  try {
    return decodeURIComponent(urlPath.split("?")[0] ?? "/");
  } catch {
    return null;
  }
}

function safeFile(decoded: string) {
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const resolved = resolve(dist, relative);
  if (resolved !== dist && !resolved.startsWith(dist + sep)) return null;
  return resolved;
}

function sendText(res: ServerResponse, status: number, body: string) {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader("content-type", "text/plain; charset=utf-8");
  res.end(body);
}

createServer((req, res) => {
  void handleApi(req, res, () => {
    try {
      const decoded = decodePath(req.url ?? "/");
      if (decoded == null) {
        sendText(res, 400, "Geçersiz yol.");
        return;
      }
      const file = safeFile(decoded);
      const exists = Boolean(file && existsSync(file) && statSync(file).isFile());
      if (!exists && file && extname(file)) {
        sendText(res, 404, "Dosya bulunamadı.");
        return;
      }
      const candidate = exists && file ? file : resolve(dist, "index.html");
      if (!existsSync(candidate)) {
        sendText(res, 404, "Uygulama derlemesi yok. Önce npm run build çalıştırın.");
        return;
      }
      res.statusCode = 200;
      res.setHeader("content-type", TYPES[extname(candidate)] ?? "application/octet-stream");
      createReadStream(candidate).pipe(res);
    } catch {
      sendText(res, 500, "Sunucu hatası.");
    }
  }).catch(() => {
    sendText(res, 500, "Sunucu hatası.");
  });
}).listen(port, () => {
  console.log(`BORSA101 http://127.0.0.1:${port}`);
});
