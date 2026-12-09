// Figure formatting shared by the mod (hooks/band.ts) and `ctk stats`, so the two never
// drift. Pure, no imports. The dash, `usd` and `fmtPct` live in hudline.ts: the plugin's and the
// root's TypeScript settings disagree on a relative import's extension, so one file cannot import
// another from shared/.

/** `haiku×1 sonnet×2`, sorted by name; empty string when there are none. */
export const fmtModels = (models: Record<string, number>): string =>
  Object.keys(models)
    .sort()
    .map(m => `${m}×${models[m]}`)
    .join(' ')
