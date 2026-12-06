import { cache } from 'react'
import { serverEnv } from '@/server-env'
import { requestIdentityHeaders } from '@/lib/api-identity'
import { FEATURE_FLAGS, type FeatureFlagKey } from './registry'

/**
 * The switchboard's own answer: the flags somebody moved from the panel
 * (CLAUDE.md §5). The registry below in `registry.ts` says what a flag is and
 * what it defaults to; this says what was decided about it since.
 *
 * It is read from `apps/api`, never from the database: `apps/app` has no
 * connection string and is not getting one (CLAUDE.md §8). The read is a
 * public route — who can *change* a flag is the door that matters
 * (`.owners()` on the panel's write route), not who can read the current
 * state, which the portal shell needs before it even knows who is browsing.
 * One read serves every request of the server instance for a few seconds
 * (below), and each request reads it once.
 */

export type FlagOverrides = Partial<Record<FeatureFlagKey, boolean>>

/**
 * How long one read of the switchboard serves every request of this server
 * instance (OOC-223). The state is the same for everybody — nothing personal
 * in it — and each read is a round trip to `apps/api` that every page paid
 * before anything of its own. Ten seconds is how late a switch flipped in
 * Funcionalidades can reach the other screens; Funcionalidades itself reads
 * the switchboard fresh (`listFeatureFlagOverrides`).
 */
const OVERRIDES_TTL_MS = 10_000

let shared: { readAt: number; overrides: Promise<FlagOverrides> } | null = null

/**
 * Memoized per request on top of the shared read, so a page reading five
 * flags still asks once even when the shared copy expires mid-render.
 */
export const getFlagOverrides = cache(async (): Promise<FlagOverrides> => {
  const now = Date.now()
  if (shared && now - shared.readAt < OVERRIDES_TTL_MS) return shared.overrides
  const read = readOverrides()
  const entry = { readAt: now, overrides: read.then((result) => result.overrides) }
  shared = entry
  // A failed read is not kept: the next request asks again.
  void read.then((result) => {
    if (!result.ok && shared === entry) shared = null
  })
  return entry.overrides
})

/**
 * On failure the platform falls back to what the code declares, and says so in
 * the log. The alternative — treating an unreachable API as "everything off" —
 * would turn a five-second blip into a 404 across the whole panel and portal,
 * for a section that was never turned off by anybody. A flag that was turned
 * off and briefly comes back is the cheaper wrong answer of the two.
 */
async function readOverrides(): Promise<{ ok: boolean; overrides: FlagOverrides }> {
  try {
    const response = await fetch(
      new URL('/api/v1/feature-flags/state', serverEnv.API_INTERNAL_URL),
      // Rate-limited per reader's IP (OOC-24): counted against Vercel's IP the
      // whole site would share one budget.
      { headers: await requestIdentityHeaders(), cache: 'no-store' },
    )

    if (!response.ok) {
      console.warn(
        `[feature-flags] /feature-flags/state answered ${response.status}; falling back to the code defaults.`,
      )
      return { ok: false, overrides: {} }
    }

    const { overrides } = (await response.json()) as {
      overrides: Record<string, boolean>
    }

    // A row whose key is no longer declared governs nothing — a flag that was
    // retired leaves its row behind, and it must not resurface as a key the
    // resolver then walks a parent chain for.
    const known: FlagOverrides = {}
    for (const [key, enabled] of Object.entries(overrides)) {
      if (key in FEATURE_FLAGS) known[key as FeatureFlagKey] = enabled
    }
    return { ok: true, overrides: known }
  } catch (error) {
    console.warn('[feature-flags] could not read the overrides; using the code defaults.', error)
    return { ok: false, overrides: {} }
  }
}
