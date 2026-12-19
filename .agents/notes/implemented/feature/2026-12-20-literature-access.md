# Agent Note: Literature discovery and institutional sessions

Status: implemented

English | [中文](2026-12-20-literature-access.zh.md)

## Problem

DBLP lists years, publication alerts require a day, and restricted PDF access depends on institutional rights.

## Decision

Join DBLP records to OpenAlex by DOI and keep undated records searchable. Use Unpaywall only with a supplied email. Handle institution sign-in in isolated Electron publisher profiles, keep cookies out of Host requests and publish only validated PDFs. Fetch the citation graph on demand.

## Alternatives considered

Using retrieval dates would generate false alerts. Sharing the system browser’s cookie jar would expose unrelated sessions.

## Consequences

An enabled session does not establish entitlement. Publisher redirects or expired sessions can still require manual downloads. Recommendations are distinct from citations.

## Testing

Exercise venue paging, metadata resolution, publisher targets, the PDF fallback and the panel with a temporary library.
