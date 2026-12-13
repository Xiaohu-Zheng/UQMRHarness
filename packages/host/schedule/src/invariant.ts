/**
 * Package-owned invariant companion for `@deepseek-ai/dsh-host-schedule`.
 * @module @deepseek-ai/dsh-host-schedule/invariant
 */

/* jscpd:ignore-start */
import type { Context } from '@deepseek-ai/cordis'
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants'

const PACKAGE_NAME = '@deepseek-ai/dsh-host-schedule'

/** Cordis companion plugin name. */
export const name = 'host-schedule-invariant'
/** Service required before the companion can reserve package ownership. */
export const inject = ['invariants']

/**
 * No runtime invariant: the capability keeps no durable event stream. Task
 * state is one YAML document whose version gate, round-trip, and cadence
 * invariants (enabled implies a pending due time; disabled implies none;
 * missed fires never replay) are pinned by the package's unit suite over a
 * temp file.
 */
const install: InvariantInstaller = () => {}

/**
 * Register this package's invariant companion.
 * @param ctx - Cordis context carrying the invariant service.
 * @returns the installed registration's disposer after setup succeeds.
 */
export const apply = (ctx: Context): Promise<() => void> =>
  Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install))
/* jscpd:ignore-end */
