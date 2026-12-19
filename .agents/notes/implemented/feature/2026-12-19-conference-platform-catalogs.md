# Agent Note: Conference catalogs expose platform-wide and individual sources

Status: implemented

English | [中文](2026-12-19-conference-platform-catalogs.zh.md)

## Problem

Paper watch readers need to choose conferences and workshops across publishing platforms. A single CVPR preset and a latest-edition scan cannot cover the CVF archive or the full OpenReview catalog.

## Decision

The source manager offers full-platform sources for OpenReview, PMLR and CVF Open Access. The catalog offers individual series, with main conferences before other tracks and workshops. New selections read all public editions. CVF discovers editions and workshop menus from its index, while OpenReview reads public accepted notes for each venue. Existing source IDs retain their stored history.

The directory excludes standalone teaching and ceremonial events. Ambiguous tracks require evidence of a public paper before display. When verification is unavailable, unverified entries stay hidden.

## Alternatives considered

**List only CVPR.** This misses ICCV, WACV, ACCV and individual workshop proceedings.

**Expand a platform selection into thousands of saved sources.** A platform source can discover new venues without rewriting the user's source list.

## Consequences

Full-platform scans can take substantial time and network traffic, so adding one starts the sweep in the background. Public API failures and unreadable legacy pages are reported. Papers without an exact publication date remain searchable without generating a dated update.

## Testing

Catalog tests cover grouping, configuration round trips, all-edition reads and failed CVF pages. The browser test covers selecting and editing sources.
