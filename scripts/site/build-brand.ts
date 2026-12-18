/**
 * Writes every logo file from the one geometry (src/components/ui/logo/geometry.ts): `npm run brand`.
 *
 * public/branding/
 *   octane-union-mark.svg          the OU emblem; switches to the small drawing below 32 px (favicon use)
 *   octane-union-mark-mono.svg     the emblem in one colour (currentColor, black on its own); the manifest's monochrome icon
 *   octane-union-logo.svg          full lock-up for dark backgrounds
 *   octane-union-logo-on-light.svg full lock-up for light backgrounds (OCTANE in void)
 *   octane-union-logo-mono.svg     full lock-up in one colour
 *   powered-by-librecorsa.svg    "Powered by LibreCorsa" badge for dark backgrounds, for sites that host a copy.
 *                                Written from the original LibreCorsa geometry (kept in geometry.ts for this badge
 *                                alone) and unchanged by the rebrand, as ADDITIONAL-TERMS.md requires.
 *   powered-by-librecorsa-on-light.svg, powered-by-librecorsa-mono.svg
 *                                the badge for light backgrounds and in one colour
 *   icon-192.png, icon-512.png   "any" app icons: the OU emblem edge to edge on transparency
 *   icon-maskable-192.png, icon-maskable-512.png
 *                                full-bleed void square, emblem inside the 80 % safe circle
 *   icon-monochrome-512.png      512 px single-colour emblem on transparency, for Android notification and themed icons
 *   apple-touch-icon.png         180 px, composed like the maskable icon (iOS rounds it and has no transparency)
 *   favicon-16.png, favicon-32.png the favicon's two small frames as PNG files
 * public/favicon.ico             16 and 32 px from the small emblem, 48 px from the full one
 *
 * Run it after changing the geometry.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { LOGO_COLORS } from "../../src/components/ui/logo/geometry";
import { ico, ouEmblemPng, ouEmblemSvg, png } from "./brand/raster";
import { ouFullLockup, poweredByBadge, svgDoc } from "./brand/svg";

const PUBLIC = join(process.cwd(), "public");
const BRANDING = join(PUBLIC, "branding");
const TITLE = "Octane Union";

/**
 * A full-bleed void square with the emblem centred and scaled so its farthest drawn pixel stays inside the safe
 * circle (radius 40 % of the side), measured on the rendered emblem rather than assumed from the path.
 */
async function maskableIcon(size: number): Promise<Buffer> {
  const probe = 1024;
  const { data, info } = await sharp(await ouEmblemPng("full", probe))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let far = 0;
  const c = (probe - 1) / 2;
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++)
      if (data[(y * info.width + x) * 4 + 3] > 0)
        far = Math.max(far, Math.hypot(x - c, y - c) + 0.5);
  const safe = size * 0.4 - 1;
  const px = Math.floor((probe * safe) / far);
  const emblem = await ouEmblemPng("full", px);
  const offset = Math.round((size - px) / 2);
  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: LOGO_COLORS.void,
    },
  })
    .composite([{ input: emblem, left: offset, top: offset }])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

async function main(): Promise<void> {
  const written: string[] = [];
  const put = (path: string, data: string | Buffer) => {
    writeFileSync(path, data);
    written.push(
      `${path.replace(`${PUBLIC}/`, "public/")} (${(Buffer.byteLength(data) / 1024).toFixed(1)} KB)`,
    );
  };

  put(join(BRANDING, "octane-union-mark.svg"), ouEmblemSvg("color", "adaptive"));
  put(
    join(BRANDING, "octane-union-mark-mono.svg"),
    ouEmblemSvg("mono", "adaptive"),
  );

  for (const [tone, file] of [
    ["on-dark", "octane-union-logo.svg"],
    ["on-light", "octane-union-logo-on-light.svg"],
    ["mono", "octane-union-logo-mono.svg"],
  ] as const) {
    const l = ouFullLockup(tone);
    put(
      join(BRANDING, file),
      svgDoc(l.inner, {
        viewBox: l.viewBox,
        title: TITLE,
        color: tone === "mono" ? "#000000" : undefined,
      }),
    );
  }

  for (const [tone, file] of [
    ["on-dark", "powered-by-librecorsa.svg"],
    ["on-light", "powered-by-librecorsa-on-light.svg"],
    ["mono", "powered-by-librecorsa-mono.svg"],
  ] as const) {
    const b = poweredByBadge(tone);
    put(
      join(BRANDING, file),
      svgDoc(b.inner, {
        viewBox: b.viewBox,
        title: "Powered by LibreCorsa",
        color: tone === "mono" ? "#000000" : undefined,
      }),
    );
  }

  for (const size of [192, 512]) {
    put(join(BRANDING, `icon-${size}.png`), await ouEmblemPng("full", size));
    put(join(BRANDING, `icon-maskable-${size}.png`), await maskableIcon(size));
  }
  put(join(BRANDING, "icon-monochrome-512.png"), await png(ouEmblemSvg("mono", "full", 512)));
  put(join(BRANDING, "apple-touch-icon.png"), await maskableIcon(180));

  const fav16 = await ouEmblemPng("small", 16);
  const fav32 = await ouEmblemPng("small", 32);
  put(
    join(PUBLIC, "favicon.ico"),
    ico([
      { size: 16, data: fav16 },
      { size: 32, data: fav32 },
      { size: 48, data: await ouEmblemPng("full", 48) },
    ]),
  );
  // the same frames as PNG files, for the UI kit's comparison and for anything that wants a PNG favicon
  put(join(BRANDING, "favicon-16.png"), fav16);
  put(join(BRANDING, "favicon-32.png"), fav32);

  console.log(written.join("\n"));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
