import { expect, test } from "vite-plus/test";
import { cn } from "./cn";

test("a caller's role radius replaces the default instead of stacking", () => {
  expect(cn("rounded-full", "rounded-card")).toBe("rounded-card");
  expect(cn("rounded-chip", "rounded-row")).toBe("rounded-row");
});

test("a type step and a colour are different groups", () => {
  expect(cn("text-secondary", "text-ink-3")).toBe("text-secondary text-ink-3");
  expect(cn("text-meta", "text-title")).toBe("text-title");
});

test("control tokens replace a caller's height", () => {
  expect(cn("h-field", "h-10")).toBe("h-10");
});
