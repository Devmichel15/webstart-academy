export function isPushFeatureEnabled() {
  return import.meta.env.VITE_ENABLE_PUSH === 'true'
}
