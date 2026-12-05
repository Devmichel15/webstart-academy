export function plural(n, singular, pluralForm) {
  const value = Number(n) || 0
  return value === 1 ? singular : (pluralForm || `${singular}s`)
}
