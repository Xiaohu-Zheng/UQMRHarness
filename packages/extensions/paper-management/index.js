/**
 * Paper management — plugin entry.
 *
 * The default export is the service plugin class: one `paperLibrary` service
 * owning the SQLite-backed library domain, the `paper_library` model tool,
 * and the JSON routes the panel reads. The browser half (`client.js`)
 * registers the right-Sidebar panel; the paper-watch panel saves interesting
 * papers into this service through `ctx.get('paperLibrary')`.
 */

import { PaperLibraryService } from './src/service.js'

export default PaperLibraryService
