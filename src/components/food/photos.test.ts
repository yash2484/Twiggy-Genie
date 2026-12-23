import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { loadDataset } from "@/server/catalog/dataset";
import manifest from "../../../scripts/photos/manifest.json";
import photos from "./photos.json";
import { baseDishName } from "./words";

/**
 * Dishes left without a photo on purpose, each with why. A missing photo is better than a wrong
 * one, so add a dish here rather than settle for something that only looks close.
 */
const KNOWN_GAPS: Record<string, string> = {};

const FOLDER = path.join(process.cwd(), "public", "dishes");
const CREDITS = Object.entries(photos);
const LICENCE_PATHS: Record<string, string> = {
  CC0: "/publicdomain/zero/1.0",
  "Public domain": "/publicdomain/mark/1.0",
  "CC BY 2.0": "/licenses/by/2.0",
  "CC BY 3.0": "/licenses/by/3.0",
  "CC BY 4.0": "/licenses/by/4.0",
  "CC BY-SA 2.0": "/licenses/by-sa/2.0",
  "CC BY-SA 3.0": "/licenses/by-sa/3.0",
  "CC BY-SA 4.0": "/licenses/by-sa/4.0",
};

describe("dish photos", () => {
  it("cover every dish in the dataset, or say why not", async () => {
    const { dishes } = await loadDataset();
    const served = new Set(dishes.map((dish) => baseDishName(dish.name)));
    const covered = [...Object.keys(photos), ...Object.keys(KNOWN_GAPS)];

    expect(covered.sort()).toEqual([...served].sort());
  });

  it.each(CREDITS)("%s is a small square WebP with no metadata", async (_dish, photo) => {
    const bytes = await readFile(path.join(FOLDER, photo.file));
    const image = await sharp(bytes).metadata();

    expect(image).toMatchObject({ format: "webp", width: 480, height: 480 });
    expect(bytes.length).toBeLessThanOrEqual(45_000);
    expect([image.exif, image.xmp, image.iptc, image.icc]).toEqual(Array(4).fill(undefined));
  });

  it.each(CREDITS)("%s has an author, a reusable licence and its source", (_dish, photo) => {
    expect(photo.title.trim()).not.toBe("");
    expect(photo.author.trim()).not.toBe("");
    expect(Object.keys(LICENCE_PATHS)).toContain(photo.license);
    expect(photo.licenseUrl).toMatch(/^https:\/\/creativecommons\.org\//);
    expect(photo.licenseUrl).toContain(LICENCE_PATHS[photo.license]);
    expect(new URL(photo.source).protocol).toBe("https:");
  });

  it("use each photo for one dish only", () => {
    for (const field of ["file", "source"] as const) {
      const values = CREDITS.map(([, photo]) => photo[field]);
      expect(new Set(values).size).toBe(values.length);
    }
  });

  it("leave nothing unused in public/dishes, and fit in 2 MB", async () => {
    const files = await readdir(FOLDER);
    expect(files.sort()).toEqual(CREDITS.map(([, photo]) => photo.file).sort());

    const sizes = await Promise.all(
      files.map(async (file) => (await readFile(path.join(FOLDER, file))).length),
    );
    expect(sizes.reduce((total, size) => total + size, 0)).toBeLessThanOrEqual(2_000_000);
  });

  it("are credited as the build manifest records them", () => {
    const recorded = Object.entries(manifest).map(([dish, { download, crop, ...credit }]) => [
      dish,
      credit,
    ]);
    const shown = CREDITS.map(([dish, { file, ...credit }]) => [dish, credit]);

    expect(Object.fromEntries(shown)).toEqual(Object.fromEntries(recorded));
  });
});
