import { describe, expect, it } from "vitest";
import { singleflight } from "./singleflight";

describe("singleflight", () => {
  it("coalesces concurrent calls for the same key", async () => {
    let loads = 0;
    let release!: (value: string) => void;
    const loader = () => {
      loads += 1;
      return new Promise<string>((resolve) => {
        release = resolve;
      });
    };

    const first = singleflight("same-key", loader);
    const second = singleflight("same-key", loader);
    expect(loads).toBe(1);
    expect(second).toBe(first);

    release("done");
    await expect(Promise.all([first, second])).resolves.toEqual(["done", "done"]);
    expect(loads).toBe(1);
  });

  it("runs different keys independently", async () => {
    const a = singleflight("key-a", async () => "a");
    const b = singleflight("key-b", async () => "b");
    await expect(Promise.all([a, b])).resolves.toEqual(["a", "b"]);
  });

  it("removes the entry after success so later calls reload", async () => {
    let loads = 0;
    const first = await singleflight("reuse-key", async () => ++loads);
    const second = await singleflight("reuse-key", async () => ++loads);
    expect(first).toBe(1);
    expect(second).toBe(2);
  });

  it("shares rejections and cleans up afterwards", async () => {
    let loads = 0;
    const failing = () => {
      loads += 1;
      return Promise.reject(new Error("boom"));
    };
    const first = singleflight("reject-key", failing);
    const second = singleflight("reject-key", failing);
    await expect(first).rejects.toThrow("boom");
    await expect(second).rejects.toThrow("boom");
    expect(loads).toBe(1);

    await expect(singleflight("reject-key", async () => "recovered")).resolves.toBe("recovered");
    expect(loads).toBe(1);
  });

  it("turns synchronous throws into shared rejections", async () => {
    let loads = 0;
    const loader = (): Promise<string> => {
      loads += 1;
      throw new Error("sync boom");
    };
    const first = singleflight("sync-key", loader);
    const second = singleflight("sync-key", loader);
    await expect(first).rejects.toThrow("sync boom");
    await expect(second).rejects.toThrow("sync boom");
    expect(loads).toBe(1);
  });
});
