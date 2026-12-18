// Runs the Next.js static export only on Render, so the Render web service's
// `npm install` build step produces the `out/` bundle that server.js serves.
// Locally and in GitHub Actions this is a no-op: those build with `npm run build`
// themselves (RENDER is not set). Render sets RENDER=true on every service.
import { spawnSync } from "node:child_process";

if (process.env.RENDER !== "true") {
  console.log("postinstall: not on Render, skipping static build");
  process.exit(0);
}

console.log("postinstall: building the static export for Render (npm run build)");
const r = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"], {
  stdio: "inherit",
});
if (r.status !== 0) process.exit(r.status ?? 1);