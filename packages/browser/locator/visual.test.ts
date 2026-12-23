import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { afterEach, expect, test } from "vitest";
import { imagesMatch } from "./visual.ts";

const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

test("相同截图通过视觉对比，尺寸不同则不通过", async () => {
  const dir = await mkdtemp(join(tmpdir(), "e2e-visual-"));
  dirs.push(dir);
  const same = join(dir, "same.png");
  const other = join(dir, "other.png");
  await writeFile(same, png(8, 8, [20, 40, 60]));
  await writeFile(other, png(8, 4, [20, 40, 60]));
  expect(await imagesMatch(same, "same.png", dir)).toBe(true);
  expect(await imagesMatch(same, "other.png", dir)).toBe(false);
});

function png(width: number, height: number, color: [number, number, number]): Buffer {
  const image = new PNG({ width, height });
  for (let i = 0; i < width * height; i += 1) {
    const offset = i << 2;
    image.data[offset] = color[0];
    image.data[offset + 1] = color[1];
    image.data[offset + 2] = color[2];
    image.data[offset + 3] = 255;
  }
  return PNG.sync.write(image);
}
