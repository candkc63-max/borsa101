import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { handleApi } from "./api.ts";

const dist = join(process.cwd(), "dist");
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

function safeFile(urlPath: string) {
  const decoded = decodeURIComponent(urlPath.split("?")[0] ?? "/");
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const resolved = normalize(join(dist, relative));
  if (!resolved.startsWith(dist)) return null;
  return resolved;
}

createServer((req, res) => {
  void handleApi(req, res, () => {
    const file = safeFile(req.url ?? "/");
    const exists = Boolean(file && existsSync(file) && statSync(file).isFile());
    if (!exists && file && extname(file)) {
      res.statusCode = 404;
      res.end("Dosya bulunamadı.");
      return;
    }
    const candidate = exists && file ? file : join(dist, "index.html");
    if (!existsSync(candidate)) {
      res.statusCode = 404;
      res.end("Uygulama derlemesi yok. Önce npm run build çalıştırın.");
      return;
    }
    res.statusCode = 200;
    res.setHeader("content-type", TYPES[extname(candidate)] ?? "application/octet-stream");
    createReadStream(candidate).pipe(res);
  });
}).listen(port, () => {
  console.log(`BORSA101 http://127.0.0.1:${port}`);
});
