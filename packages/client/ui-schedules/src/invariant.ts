/**
 * Package-owned invariant companion for `@deepseek-ai/dsh-client-ui-schedules`.
 * @module @deepseek-ai/dsh-client-ui-schedules/invariant
 */

/* jscpd:ignore-start */
import type { Context } from '@deepseek-ai/cordis'
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants'

const PACKAGE_NAME = '@deepseek-ai/dsh-client-ui-schedules'

/** Cordis companion plugin name. */
export const name = 'ui-schedules-invariant'
/** Service required before the companion can reserve package ownership. */
export const inject = ['invariants']

/**
 * No runtime invariant: the browser half keeps no durable state — the roster
 * and every mutation live on the Host behind the gateway's schedule domain,
 * and the panel's rendering contract is pinned by its client-face suite.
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
