import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"

const { authRef, notificationRef, showSuccess } = vi.hoisted(() => ({
  authRef: { current: false },
  notificationRef: { current: null },
  showSuccess: vi.fn(),
}))

vi.mock("../contexts/AuthContext.jsx", () => ({
  useAuthContext: () => ({ isAuthenticated: authRef.current, user: authRef.current ? { id: "auth-1" } : null }),
}))

vi.mock("../contexts/NotificationContext.jsx", () => ({
  useNotificationContext: () => notificationRef.current,
}))

vi.mock("../contexts/ToastContext.jsx", () => ({
  useToast: () => ({ showSuccess }),
}))

vi.mock("../services/onboardingService.js", () => ({
  getOnboardingStatus: vi.fn(async () => null),
  saveOnboardingProgress: vi.fn(async (_uid, value) => value),
}))
vi.mock("../services/learningProfileService.js", () => ({
  getAssessmentStatus: vi.fn(async () => false),
}))
vi.mock("../services/studyPlanService.js", () => ({
  getStudyPlan: vi.fn(async () => null),
  generateAndSaveStudyPlan: vi.fn(async () => null),
}))

function makeNotificationContext(overrides = {}) {
  notificationRef.current = {
    supported: true,
    permission: "default",
    devices: [],
    busy: false,
    enable: vi.fn(async () => ({})),
    enableBeforeSignIn: vi.fn(async () => ({})),
    error: "",
    ...overrides,
  }
  return notificationRef.current
}

beforeEach(() => {
  vi.stubEnv("VITE_ENABLE_PUSH", "true")
  localStorage.clear()
  authRef.current = false
  showSuccess.mockReset()
})

afterEach(() => vi.unstubAllEnvs())

describe("convite de notificações", () => {
  it("não substitui o fluxo em chat por um convite imediato", async () => {
    authRef.current = true
    makeNotificationContext()
    const { default: Onboarding } = await import("../pages/Onboarding.jsx")
    render(
      <MemoryRouter initialEntries={["/onboarding"]}>
        <Routes>
          <Route path="/onboarding" element={<Onboarding />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Como queres que te chamemos/i)).toBeTruthy()
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("convida uma conta existente fora das rotas de onboarding", async () => {
    authRef.current = true
    const context = makeNotificationContext()
    const { PushOnboarding } = await import("../components/notifications/PushOnboarding.jsx")
    render(
      <MemoryRouter initialEntries={["/"]}>
        <PushOnboarding />
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByRole("dialog")).not.toBeNull())
    await screen.findByRole("button", { name: /Ativar notificações/i })
    expect(context.enable).toBeDefined()
  })
})
