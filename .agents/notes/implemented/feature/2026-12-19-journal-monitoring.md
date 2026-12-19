# Agent Note: Journal monitoring by ISSN

Status: implemented

English | [中文](2026-12-19-journal-monitoring.zh.md)

## Problem

Publisher feeds can omit publication dates or redirect to a sign-in page. Users need to monitor journals without knowing a feed URL.

## Decision

Resolve titles and ISSNs against OpenAlex and Crossref. Keep one source per journal, including its print and electronic identifiers. Reuse existing preset IDs and supplement the metadata services with their publisher feeds. Check each provider independently and retain partial results. Revisit recent dates to catch indexing delays and let the publication history suppress repeated alerts.

## Alternatives considered

A feed alone cannot provide reliable dates. Using the date of retrieval would present backfilled articles as new publications.

## Consequences

Public metadata does not grant full-text access. A journal can have incomplete coverage or missing publication days. Provider counts reflect records read before merging.

## Testing

Journal tests exercise lookup, saved sources, pagination, partial failures, metadata merging and dated alerts.
