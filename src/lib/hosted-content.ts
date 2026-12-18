/**
 * What a copy of the game can list. The repository carries no car and no circuit: every one, RISE Motordrome and the
 * LC26 and LC25 Prototypes among them, lives on librecorsa.org only, in the librecorsa-assets R2 bucket, which
 * `cloudflare/worker.js` serves from the same paths. So a build of a clone lists nothing (its pages say where the game
 * is played), `npm run dev` lists the few below, and the deploy (`.github/workflows/deploy-pages.yml`) sets
 * `NEXT_PUBLIC_HOSTED_CONTENT=1` to list everything. Set it in `.env.local` too if you have the hosted files in
 * `public/` (they are gitignored).
 */
const HOSTED_LISTED = process.env.NEXT_PUBLIC_HOSTED_CONTENT === "1";

/**
 * With `NEXT_PUBLIC_HOSTED_CONTENT=1`, `NEXT_PUBLIC_HOSTED_ALLOW` (car and circuit ids, comma-separated) lists only those
 * of the hosted ones: the App Store build (`apple/build-web.mjs`) names the hosted content cleared for the stores
 */
const HOSTED_ALLOW: ReadonlySet<string> | null = process.env.NEXT_PUBLIC_HOSTED_ALLOW
  ? new Set(process.env.NEXT_PUBLIC_HOSTED_ALLOW.split(",").map((id) => id.trim()).filter(Boolean))
  : null;

/**
 * Whether every hosted file is this build's: on librecorsa.org and in the desktop app. Not in a clone, nor in the App
 * Store build, which lists only the hosted cars and circuits it names: the hosted sounds and tyre art that go beyond a
 * listed car's own files (another modder's engine sound, the Pirelli sidewalls) follow this, not the lists.
 */
export const HOSTED_CONTENT = HOSTED_LISTED && HOSTED_ALLOW === null;

/** The site that serves the hosted cars and circuits */
export const HOSTED_ORIGIN = "https://librecorsa.org";

const hostedListed = (id: string): boolean => HOSTED_LISTED && (HOSTED_ALLOW === null || HOSTED_ALLOW.has(id));

/** The cars in the repository: none, every one is hosted */
export const REPO_CAR_IDS: ReadonlySet<string> = new Set([]);

/**
 * The circuits in the repository: Octane Union's shipped CC0 Test Pad (`public/tracks/ou_pad/`, generated for
 * LibreCorsa by `scripts/tracks/build-test-pad.ts`) and the 32 real Grand Prix outlines built from the MIT-licensed
 * bacinger/f1-circuits GeoJSON (public/tracks/f1_* folders, `scripts/tracks/build-f1-circuits.ts`). Hosted circuits stay hosted
 */
export const REPO_TRACK_IDS: ReadonlySet<string> = new Set([
  "ou_pad",
  "f1_albert_park",
  "f1_shanghai",
  "f1_suzuka",
  "f1_bahrain",
  "f1_jeddah",
  "f1_miami",
  "f1_montreal",
  "f1_monaco",
  "f1_barcelona",
  "f1_spielberg",
  "f1_silverstone",
  "f1_spa",
  "f1_hungaroring",
  "f1_zandvoort",
  "f1_monza",
  "f1_madrid",
  "f1_baku",
  "f1_marina_bay",
  "f1_cota",
  "f1_mexico_city",
  "f1_interlagos",
  "f1_las_vegas",
  "f1_lusail",
  "f1_yas_marina",
  "f1_imola",
  "f1_nurburgring",
  "f1_paul_ricard",
  "f1_hockenheim",
  "f1_portimao",
  "f1_mugello",
  "f1_sepang",
  "f1_istanbul",
]);

/**
 * What `npm run dev` lists beyond the repository's own: RISE Motordrome, the LC26 and the LC25, so a contributor can
 * drive the game from a clone. The dev server fetches their files from librecorsa.org when they aren't in `public/`
 * (`next.config.ts`, which names their folders). Never in a build, nor in a script (no NODE_ENV of "development").
 */
const DEV_LISTED_IDS: ReadonlySet<string> = new Set(
  process.env.NODE_ENV === "development" ? ["rwanda_official_short", "rwanda_official", "lc26", "lc25"] : []
);

/** Whether this copy lists a car */
export const carListed = (id: string): boolean => REPO_CAR_IDS.has(id) || DEV_LISTED_IDS.has(id) || hostedListed(id);

/** Whether this copy lists a circuit */
export const trackListed = (id: string): boolean => REPO_TRACK_IDS.has(id) || DEV_LISTED_IDS.has(id) || hostedListed(id);
