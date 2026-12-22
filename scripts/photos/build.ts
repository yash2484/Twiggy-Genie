/**
 * Rebuilds public/dishes and src/components/food/photos.json from manifest.json.
 * Originals are cached in the system temp directory and never committed.
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import sharp from "sharp";
import { z } from "zod";

const SIZE = 480;
// Low enough that all 46 base names at the cap still fit the 2 MB folder budget.
const MAX_BYTES = 42_000;
const QUALITIES = [82, 76, 70, 64, 58, 52];
// Grainy rice will not fit at a decent quality. A slight blur, invisible at card size, beats
// dropping the quality until it blocks.
const SOFTENING = [0, 0.5, 0.8, 1.1];

const httpsUrl = z.url({ protocol: /^https$/ });
const manifestSchema = z.record(
  z.string().min(1),
  z.strictObject({
    title: z.string().min(1),
    author: z.string().min(1),
    license: z.string().regex(/^(CC0|Public domain|CC BY(-SA)? \d\.\d)$/),
    licenseUrl: httpsUrl,
    source: httpsUrl,
    download: httpsUrl,
    // Centre of the crop as fractions of the upright original; zoom 1 is the largest square.
    crop: z.strictObject({
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
      zoom: z.number().min(1).max(4),
    }),
  }),
);
type Crop = z.infer<typeof manifestSchema>[string]["crop"];

const root = path.resolve(import.meta.dirname, "..", "..");
const outputDir = path.join(root, "public", "dishes");
const creditsFile = path.join(root, "src", "components", "food", "photos.json");
const cacheDir = path.join(tmpdir(), "dish-photo-originals");

async function original(url: string): Promise<Buffer> {
  const cached = path.join(cacheDir, createHash("sha256").update(url).digest("hex"));
  try {
    return await readFile(cached);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  for (let attempt = 1; attempt <= 5; attempt++) {
    const response = await fetch(url, { headers: { "User-Agent": "dish-photo-fetcher/1.0" } });
    if (response.ok) {
      const bytes = Buffer.from(await response.arrayBuffer());
      await writeFile(cached, bytes);
      await sleep(1000);
      return bytes;
    }
    if (response.status !== 429 && response.status < 500) {
      throw new Error(`${response.status} for ${url}`);
    }
    await sleep((Number(response.headers.get("retry-after")) || 15 * attempt) * 1000);
  }
  throw new Error(`Gave up on ${url}`);
}

async function render(input: Buffer, crop: Crop) {
  // Apply the EXIF orientation first, so the crop coordinates refer to the upright picture.
  const upright = await sharp(input)
    .autoOrient()
    .png({ compressionLevel: 1 })
    .toBuffer({ resolveWithObject: true });
  const { width, height } = upright.info;
  const side = Math.round(Math.min(width, height) / crop.zoom);
  const offset = (centre: number, length: number) =>
    Math.min(Math.max(Math.round(centre * length - side / 2), 0), length - side);
  const square = sharp(upright.data)
    .extract({
      left: offset(crop.x, width),
      top: offset(crop.y, height),
      width: side,
      height: side,
    })
    .resize(SIZE, SIZE);

  for (const sigma of SOFTENING) {
    for (const quality of QUALITIES) {
      const softened = sigma ? square.clone().blur(sigma) : square.clone();
      const output = await softened.webp({ quality, effort: 6, smartSubsample: true }).toBuffer();
      if (output.length <= MAX_BYTES) return { output, quality, sigma };
    }
  }
  throw new Error(`Still over ${MAX_BYTES} bytes after softening`);
}

function fileName(dish: string): string {
  const kebab = dish
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${kebab}.webp`;
}

const manifest = manifestSchema.parse(
  JSON.parse(await readFile(path.join(import.meta.dirname, "manifest.json"), "utf8")),
);
await mkdir(cacheDir, { recursive: true });
await mkdir(outputDir, { recursive: true });

const credits: Record<string, object> = {};
let total = 0;
for (const [dish, photo] of Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b))) {
  const file = fileName(dish);
  const { output, quality, sigma } = await render(await original(photo.download), photo.crop);
  await writeFile(path.join(outputDir, file), output);
  total += output.length;
  const { title, author, license, licenseUrl, source } = photo;
  credits[dish] = { file, title, author, license, licenseUrl, source };
  const size = `${(output.length / 1000).toFixed(1)} KB`;
  console.log(`${file.padEnd(32)} ${size}  q${quality}${sigma ? `  softened ${sigma}` : ""}`);
}

const wanted = new Set(Object.keys(manifest).map(fileName));
for (const file of await readdir(outputDir)) {
  if (file.endsWith(".webp") && !wanted.has(file)) await rm(path.join(outputDir, file));
}
await writeFile(creditsFile, `${JSON.stringify(credits, null, 2)}\n`);
console.log(`${wanted.size} photos, ${(total / 1_000_000).toFixed(2)} MB`);
