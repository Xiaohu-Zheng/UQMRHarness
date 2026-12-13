# @deepseek-ai/dsh-client-ui-plugin-market

English | [中文](README.zh.md)

Browser-side plugin contributing the sidebar "More" menu's plugin rows: a curated plugin catalog panel and a three-step authoring wizard panel.

## What it registers

- **More rows** (`panels.registerAction`): "Browse more plugins" and "Create your own plugin".
- **Catalog panel** (`plugin-market`, nav:false): real, shipped entry points of the ecosystem (repository, examples, first-plugin docs, HMR plugin), each with a page action and, when composable, its `cordis.yml` patch snippet to copy.
- **Authoring panel** (`plugin-create`, nav:false): the shipped first-plugin tutorial condensed to three steps — module template, overlay template, launch command — each verbatim-copyable.

## How it collaborates

Everything goes through the sidebar panel service (`ctx.panels`, provided by `@deepseek-ai/dsh-client-ui-sidebar`); this package never touches the sidebar shell or slots. Panels are `nav:false`, so they open only from the More rows. Dictionary: `plugin-market` namespace, zh/en.

## Node half

Empty `apply()` so the plugin appears in the host cordis.yml / Loader; the browser half ships via `exports["./client"]`.

## Model Experience

None, as both panels render static curated content and verbatim-copyable snippets; neither panel registers a prompt, schema, or any other model-facing surface.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

- **The catalog is a compiled-in snapshot** — the curated entries are a static list in this package; discovering plugins from a live registry would be a new capability, not a data update.
- **The wizard cannot validate or reload** — it hands out a template and the install location; validating a hand-edited `cordis.yml` and driving the reload stay manual by design.
