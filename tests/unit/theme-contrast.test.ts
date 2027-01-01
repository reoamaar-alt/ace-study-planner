import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
function tokens(selector: string) {
  const block = css.split(selector + " {")[1]?.split("}")[0];
  if (!block) throw new Error("Missing theme: " + selector);
  return Object.fromEntries(Array.from(block.matchAll(/--([\w-]+):\s*([^;]+);/g), ([, key, value]) => [key!, value!.trim()]));
}
function luminance(color: string) {
  if (!/^#[a-f\d]{6}$/i.test(color)) throw new Error("Expected hex color: " + color);
  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
    .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722;
}
const pairs = [
  ["foreground", "background"], ["card-foreground", "card"],
  ["muted-foreground", "muted"], ["muted-foreground", "background"],
  ["primary-foreground", "primary"], ["primary", "background"],
  ["secondary-foreground", "secondary"], ["accent-foreground", "accent"],
  ["destructive-foreground", "destructive"], ["destructive", "danger-soft"],
  ["success", "success-soft"], ["warning", "warning-soft"],
  ["official-foreground", "official"], ["estimate", "estimate-soft"],
] as const;
for (const mode of [":root", ".dark"]) {
  describe(mode + " semantic contrast", () => {
    const theme = { ...tokens(":root"), ...tokens(mode) };
    const resolve = (key: string): string => {
      const value = theme[key];
      if (!value) throw new Error("Missing token " + key);
      const alias = /^var\(--([\w-]+)\)$/.exec(value);
      return alias ? resolve(alias[1]!) : value;
    };
    it.each(pairs)("%s on %s >= 4.5:1", (foreground, background) => {
      const a = luminance(resolve(foreground));
      const b = luminance(resolve(background));
      expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
    });
  });
}
