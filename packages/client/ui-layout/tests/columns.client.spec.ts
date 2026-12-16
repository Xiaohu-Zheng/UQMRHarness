import { describe, expect, it } from 'vitest'
import {
  CENTER_MIN, clampWidth, computeColumns,
  DETAILS_DEFAULT, DETAILS_MIN, DOCK_DEFAULT, DOCK_MAX, DOCK_MIN, DOCK_RAIL,
  SIDEBAR_COLLAPSED, SIDEBAR_DEFAULT, SIDEBAR_MIN,
} from '@deepseek-ai/dsh-client-ui-layout/src/client/columns.ts'

// Numeric preference form (0 = closed); helpers keep the scenario names readable.
const open = (width: number) => width
const closed = (_width: number) => 0

describe('clampWidth', () => {
  it('clamps into the range and rounds', () => {
    expect(clampWidth(250.4, 240, 420)).toBe(250)
    expect(clampWidth(100, 240, 420)).toBe(240)
    expect(clampWidth(9999, 240, 420)).toBe(420)
  })
})

describe('computeColumns', () => {
  it('fits a maximized dock to the viewport and leaves a fixed rail when folded', () => {
    expect(computeColumns(1920, SIDEBAR_DEFAULT, 0, DOCK_MAX).dock).toBe(DOCK_MAX)
    expect(computeColumns(1600, SIDEBAR_DEFAULT, 0, DOCK_MAX).dock).toBe(1600 - SIDEBAR_DEFAULT - CENTER_MIN)
    expect(computeColumns(1600, SIDEBAR_DEFAULT, 0, DOCK_RAIL).dock).toBe(DOCK_RAIL)
  })

  it('step 1: everything fits at preferred widths', () => {
    const cols = computeColumns(1920, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(DOCK_DEFAULT))
    expect(cols).toEqual({ sidebar: 280, center: 1920 - 280 - 360 - 440, details: 360, dock: 440 })
  })

  it('closed sidebar keeps its compact rail while closed details and dock contribute zero width', () => {
    expect(computeColumns(1920, closed(300), closed(360), closed(440)))
      .toEqual({ sidebar: SIDEBAR_COLLAPSED, center: 1920 - SIDEBAR_COLLAPSED, details: 0, dock: 0 })
  })

  it('preferences beyond the clamp range are clamped before solving', () => {
    // 2500 keeps every clamped preference inside step 1 (420+300+960+640 = 2320),
    // so the assertion observes the clamps alone, not a later concession step.
    const cols = computeColumns(2500, open(9999), open(1), open(9999))
    expect(cols.sidebar).toBe(420)
    expect(cols.details).toBe(300)
    expect(cols.dock).toBe(DOCK_MAX)
    expect(computeColumns(1920, open(1), open(DETAILS_DEFAULT), open(DOCK_DEFAULT)).sidebar).toBe(SIDEBAR_MIN)
  })

  it('step 2: details shrinks first, center pinned at min', () => {
    // 280 + 360 + 640 = 1280 > 1250; details concedes to 1250-280-640 = 330.
    const cols = computeColumns(1250, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), closed(DOCK_DEFAULT))
    expect(cols).toEqual({ sidebar: 280, center: CENTER_MIN, details: 330, dock: 0 })
  })

  it('boundary: exactly at the step-1/step-2 seam', () => {
    const cols = computeColumns(300 + 360 + CENTER_MIN, open(300), open(360), closed(440))
    expect(cols).toEqual({ sidebar: 300, center: CENTER_MIN, details: 360, dock: 0 })
    const one = computeColumns(300 + 360 + CENTER_MIN - 1, open(300), open(360), closed(440))
    expect(one).toEqual({ sidebar: 300, center: CENTER_MIN, details: 359, dock: 0 })
  })

  it('step 3: details auto-closes, dock keeps its preferred width in the freed space', () => {
    // 280+360+440+640 = 1720 > 1500; details min (300) still starves center
    // (280+300+440+640 = 1660 > 1500) → details 0; dock fits whole:
    // center = 1500-280-440 = 780.
    const cols = computeColumns(1500, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(DOCK_DEFAULT))
    expect(cols).toEqual({ sidebar: 280, center: 780, details: 0, dock: 440 })
  })

  it('step 3: dock shrinks toward its minimum when the freed space is still short', () => {
    // 280+300+440+640 = 1660 > 1300 → dock concedes to 1300-280-640 = 380.
    const cols = computeColumns(1300, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(DOCK_DEFAULT))
    expect(cols).toEqual({ sidebar: 280, center: CENTER_MIN, details: 0, dock: 380 })
  })

  it('boundary: exactly at the step-3/step-4 seam', () => {
    // Dock's min (320) exactly fits after details closed: 280+320+640 = 1240.
    const fits = computeColumns(1240, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(DOCK_DEFAULT))
    expect(fits).toEqual({ sidebar: 280, center: CENTER_MIN, details: 0, dock: DOCK_MIN })
    const starved = computeColumns(1239, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(DOCK_DEFAULT))
    expect(starved).toEqual({ sidebar: 280, center: 959, details: 0, dock: 0 })
  })

  it('step 4: dock auto-closes when its min still starves center', () => {
    // 280+320+640 = 1240 > 1200 → dock 0; center = 1200-280 = 920.
    const cols = computeColumns(1200, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(DOCK_DEFAULT))
    expect(cols).toEqual({ sidebar: 280, center: 920, details: 0, dock: 0 })
  })

  it('the sidebar never concedes: center absorbs the deficit below CENTER_MIN', () => {
    // 700 < 280+640: sidebar keeps 280, center takes 420 < CENTER_MIN.
    const cols = computeColumns(700, open(SIDEBAR_DEFAULT), closed(DETAILS_DEFAULT), closed(DOCK_DEFAULT))
    expect(cols).toEqual({ sidebar: SIDEBAR_DEFAULT, center: 420, details: 0, dock: 0 })
  })

  it('sidebar-closed narrow window: details concedes then auto-closes', () => {
    const fits = computeColumns(SIDEBAR_COLLAPSED + DETAILS_MIN + CENTER_MIN, closed(300), open(DETAILS_DEFAULT), closed(440))
    expect(fits).toEqual({ sidebar: SIDEBAR_COLLAPSED, center: CENTER_MIN, details: DETAILS_MIN, dock: 0 })
    const starved = computeColumns(SIDEBAR_COLLAPSED + DETAILS_MIN + CENTER_MIN - 1, closed(300), open(DETAILS_DEFAULT), closed(440))
    expect(starved).toEqual({
      sidebar: SIDEBAR_COLLAPSED,
      center: DETAILS_MIN + CENTER_MIN - 1,
      details: 0,
      dock: 0,
    })
  })

  it('tiny viewport: details and dock close, sidebar holds, center takes the remainder', () => {
    const cols = computeColumns(400, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(DOCK_DEFAULT))
    expect(cols.details).toBe(0)
    expect(cols.dock).toBe(0)
    expect(cols.sidebar).toBe(SIDEBAR_DEFAULT)
    expect(cols.center).toBe(Math.max(0, 400 - SIDEBAR_DEFAULT))
  })

  it('recovery is pure: re-widening restores preferred widths untouched', () => {
    const squeezed = computeColumns(1100, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(DOCK_DEFAULT))
    expect(squeezed.details).toBe(0)
    expect(squeezed.dock).toBe(0)
    const restored = computeColumns(1920, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(DOCK_DEFAULT))
    expect(restored.details).toBe(DETAILS_DEFAULT)
    expect(restored.dock).toBe(DOCK_DEFAULT)
    expect(restored.sidebar).toBe(SIDEBAR_DEFAULT)
  })
})

describe('computeColumns — degenerate viewports', () => {
  it('sidebar closed and viewport below CENTER_MIN: details and dock auto-close, center takes the rest', () => {
    // Reaches step 4's auto-close with the compact rail sidebar.
    expect(computeColumns(500, closed(300), open(DETAILS_DEFAULT), open(DOCK_DEFAULT)))
      .toEqual({ sidebar: SIDEBAR_COLLAPSED, center: 500 - SIDEBAR_COLLAPSED, details: 0, dock: 0 })
  })
})
