// Static file server for the game's Next.js static export (`out/`), used by the
// Render web service (startCommand: node server.js). Dependency-free: Node's
// built-in http + fs. Serves out/, answers /healthz with 200 for the health
// check, and resolves directory routes to their Next export (path.html or
// path/index.html) so the browser and the game's client-side routing work.
const { createServer } = require("node:http");
const { createReadStream, statSync } = require("node:fs");
const { extname, join, normalize, resolve } = require("node:path");

const root = resolve(process.cwd(), "out");
const port = Number(process.env.PORT) || 10000;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
  ".glb": "model/gltf-binary",
  ".bin": "application/octet-stream",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
};

/** Resolve a URL pathname to a file under out/, or null when there's no match */
function resolveFile(urlPath) {
  let p = decodeURIComponent(urlPath.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  // normalize and clamp inside root (defend against ../ traversal)
  const target = resolve(join(root, normalize(p)));
  if (target !== root && !target.startsWith(root + "\\") && !target.startsWith(root + "/")) return null;
  const candidates = [target, target + ".html", join(target, "index.html")];
  for (const c of candidates) {
    try {
      if (statSync(c).isFile()) return c;
    } catch {
      /* not this one */
    }
  }
  return null;
}

const server = createServer((req, res) => {
  const url = req.url || "/";
  if (url.startsWith("/healthz")) {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("ok");
    return;
  }
  const file = resolveFile(url);
  if (!file) {
    res.writeHead(404, { "content-type": "text/html; charset=utf-8" });
    res.end('<h1>404</h1><p>Not found. <a href="/">Home</a></p>');
    return;
  }
  res.writeHead(200, { "content-type": TYPES[extname(file).toLowerCase()] || "application/octet-stream" });
  createReadStream(file).pipe(res);
});

server.listen(port, () => {
  console.log("monoposto: static export of " + root + " served on :" + port);
});