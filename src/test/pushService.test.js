import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

let originalWindow
let originalNavigator
let originalNotification

beforeEach(() => {
  vi.resetModules()
  originalWindow = globalThis.window
  originalNavigator = globalThis.navigator
  originalNotification = globalThis.Notification
  globalThis.window = {
    PushManager: function PushManager() {},
    matchMedia: vi.fn(() => ({ matches: false })),
  }
  globalThis.navigator = {
    userAgent: "Chrome",
    serviceWorker: { getRegistration: vi.fn(), register: vi.fn() },
  }
  globalThis.Notification = { permission: "default", requestPermission: vi.fn(async () => "granted") }
  globalThis.window.Notification = globalThis.Notification
})

afterEach(() => {
  globalThis.window = originalWindow
  globalThis.navigator = originalNavigator
  globalThis.Notification = originalNotification
  vi.clearAllMocks()
})

describe("pushService — detecção básica", () => {
  it("deteta suporte quando PushManager, service worker e Notification existem", async () => {
    const service = await import("../services/pushService.js")
    expect(service.isPushSupported()).toBe(true)
  })

  it("deteta desktop pela plataforma do navegador", async () => {
    const service = await import("../services/pushService.js")
    expect(service.detectPlatform()).toBe("desktop")
  })

  it("não considera iPhone instalado quando não está em standalone", async () => {
    globalThis.navigator.userAgent = "iPhone"
    globalThis.navigator.platform = "iPhone"
    globalThis.window.navigator = globalThis.navigator
    const service = await import("../services/pushService.js")
    expect(service.isIosWithoutInstalledApp()).toBe(true)
  })

  it("lê a permissão do Notification", async () => {
    const service = await import("../services/pushService.js")
    expect(service.getNotificationPermission()).toBe("default")
  })
})
