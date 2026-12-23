import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { PNG } from "pngjs";
import type { Page } from "playwright";

export interface VisualBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 在当前页截图里找模板。找不到就抛错，调用方当成定位失败。 */
export async function findVisualBox(page: Page, imagePath: string, root: string | undefined): Promise<VisualBox> {
  const file = isAbsolute(imagePath) ? imagePath : resolve(root ?? process.cwd(), imagePath);
  const template = PNG.sync.read(await readFile(file));
  const shot = PNG.sync.read(await page.screenshot({ type: "png" }));
  const found = matchTemplate(shot, template);
  if (!found) throw new Error(`页面上没有匹配到视觉模板「${imagePath}」`);
  return found;
}

export async function imagesMatch(actualPath: string, expectedPath: string, root: string | undefined): Promise<boolean> {
  const expectedFile = isAbsolute(expectedPath) ? expectedPath : resolve(root ?? process.cwd(), expectedPath);
  const actual = PNG.sync.read(await readFile(actualPath));
  const expected = PNG.sync.read(await readFile(expectedFile));
  if (actual.width !== expected.width || actual.height !== expected.height) return false;
  return diffRatio(actual, expected) <= 0.02;
}

function matchTemplate(shot: PNG, template: PNG): VisualBox | undefined {
  if (template.width > shot.width || template.height > shot.height) return undefined;
  let best: { box: VisualBox; score: number } | undefined;
  const maxX = shot.width - template.width;
  const maxY = shot.height - template.height;
  // 步长 2，避免整页逐像素比对太慢。模板本身不大。
  for (let y = 0; y <= maxY; y += 2) {
    for (let x = 0; x <= maxX; x += 2) {
      const score = regionDiff(shot, template, x, y);
      if (score > 0.08) continue;
      if (!best || score < best.score) best = { box: { x, y, width: template.width, height: template.height }, score };
      if (score === 0) return best.box;
    }
  }
  return best?.box;
}

function regionDiff(shot: PNG, template: PNG, left: number, top: number): number {
  let diff = 0;
  const total = template.width * template.height;
  for (let y = 0; y < template.height; y += 1) {
    for (let x = 0; x < template.width; x += 1) {
      const a = pixel(shot, left + x, top + y);
      const b = pixel(template, x, y);
      if (Math.abs(a[0] - b[0]) > 24 || Math.abs(a[1] - b[1]) > 24 || Math.abs(a[2] - b[2]) > 24) diff += 1;
    }
  }
  return diff / total;
}

function diffRatio(left: PNG, right: PNG): number {
  let diff = 0;
  const total = left.width * left.height;
  for (let y = 0; y < left.height; y += 1) {
    for (let x = 0; x < left.width; x += 1) {
      const a = pixel(left, x, y);
      const b = pixel(right, x, y);
      if (Math.abs(a[0] - b[0]) > 24 || Math.abs(a[1] - b[1]) > 24 || Math.abs(a[2] - b[2]) > 24) diff += 1;
    }
  }
  return diff / total;
}

function pixel(image: PNG, x: number, y: number): [number, number, number] {
  const index = (image.width * y + x) << 2;
  return [image.data[index] ?? 0, image.data[index + 1] ?? 0, image.data[index + 2] ?? 0];
}
