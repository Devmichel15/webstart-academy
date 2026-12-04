import { beforeEach, describe, expect, it, vi } from "vitest";

const { fakeSupabase } = vi.hoisted(() => ({
  fakeSupabase: {
    functions: { invoke: vi.fn() },
    rpc: vi.fn(),
  },
}));

vi.mock("../lib/supabase.js", () => ({ supabase: fakeSupabase }));

function makeRegistration(scriptURL) {
  return {
    active: { scriptURL },
    waiting: null,
    installing: null,
    unregister: vi.fn(async () => true),
  };
}

describe("getServiceWorkerRegistration em desenvolvimento", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_VAPID_PUBLIC_KEY", "AA");
    globalThis.caches = {
      keys: vi.fn(async () => ["webstart-static-assets"]),
      delete: vi.fn(async () => true),
    };
  });

  it("remove o service worker de produção antigo e regista o dev SW", async () => {
    const stale = makeRegistration("http://localhost:5173/sw.js");
    const dev = makeRegistration("http://localhost:5173/dev-sw.js?dev-sw");
    const register = vi.fn(async () => dev);

    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistrations: vi.fn(async () => [stale]),
        register,
      },
    });

    const { getServiceWorkerRegistration } = await import(
      "../services/pushService.js"
    );
    const result = await getServiceWorkerRegistration();

    expect(stale.unregister).toHaveBeenCalledTimes(1);
    expect(caches.keys).toHaveBeenCalled();
    expect(caches.delete).toHaveBeenCalledWith("webstart-static-assets");
    expect(register).toHaveBeenCalledWith("/dev-sw.js?dev-sw", {
      type: "module",
    });
    expect(result).toBe(dev);
  });

  it("não remove registos que não sejam o /sw.js de produção", async () => {
    const dev = makeRegistration("http://localhost:5173/dev-sw.js?dev-sw");
    const register = vi.fn(async () => dev);

    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistrations: vi.fn(async () => [dev]),
        register,
      },
    });

    const { getServiceWorkerRegistration } = await import(
      "../services/pushService.js"
    );
    await getServiceWorkerRegistration();

    expect(dev.unregister).not.toHaveBeenCalled();
    expect(caches.keys).not.toHaveBeenCalled();
    expect(register).toHaveBeenCalledWith("/dev-sw.js?dev-sw", {
      type: "module",
    });
  });
});
