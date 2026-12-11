// UQMR brand wordmark: dolphin mark + "UQMR" lettering. The lettering rides
// currentColor so it follows the ambient ink in both themes; the mark is the
// shared /uqmr.png host asset (apps/web/public).

import type { IconProps } from './icons/props.ts'

/**
 * Render the UQMR wordmark (mark + lettering).
 * @param props.size - mark edge length in px (default 24; the lettering scales with it).
 * @param props.className - extra class for layout placement.
 * @returns the wordmark span (aria-hidden decorative brand art).
 */
export function BrandWordmark({ size = 24, className }: IconProps) {
  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: Math.round(size * 0.3),
        height: size,
      }}
      aria-hidden="true"
    >
      <img src="/uqmr.png" width={size} height={size} alt="" />
      <span
        style={{
          fontSize: Math.round(size * 0.62),
          fontWeight: 600,
          letterSpacing: Math.max(size * 0.02, 0.5),
          lineHeight: 1,
        }}
      >
        UQMR
      </span>
    </span>
  )
}
