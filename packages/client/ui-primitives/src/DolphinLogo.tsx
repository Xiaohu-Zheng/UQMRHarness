// UQMR dolphin mark, rendered from the web host's /uqmr.png asset
// (apps/web/public, generated from branding/UQMRHarness.png). Square 1:1;
// the ink is baked into the asset instead of following currentColor.

import type { IconProps } from './icons/props.ts'

/**
 * Render the UQMR dolphin mark.
 * @param props.size - edge length in px (default 24).
 * @param props.className - extra class for layout placement.
 * @returns the dolphin img (aria-hidden; pair with the wordmark for accessibility).
 */
export function DolphinLogo({ size = 24, className }: IconProps) {
  return (
    <img
      src="/uqmr.png"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      alt=""
    />
  )
}
