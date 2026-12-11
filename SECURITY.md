# Security and privacy model

## Browser-only player-file processing

The GitHub Pages edition loads the Go parser/exporter as WebAssembly. The selected .plr file is read by the browser, copied into the WASM runtime and processed in memory. Parse and export do not call a remote API. The application does not intentionally save player-file bytes to localStorage, cookies, IndexedDB, GitHub or an application server.

GitHub Pages receives ordinary website requests (HTML, JavaScript, CSS, WASM, fonts and data files). GitHub may collect standard access logs and request metadata for hosting. This is separate from the player-file contents.

The source repository still contains a native Go HTTP server for the local desktop edition and its regression tests. The Pages workflow does not deploy or expose that server.

## File handling

- Maximum accepted player-file size: 32 MiB.
- The original file is held in browser memory and is not mutated by the parser.
- Export validates the edited player data and verifies the encrypted output by decrypting and parsing it again.
- Save, Save & Copy and Download are explicit user actions.
- The browser's File System Access API is used only after the user grants permission. Download uses the normal browser download flow.

## Browser security

- Use the HTTPS GitHub Pages URL; do not open the site through file://.
- The app does not need CORS access to a backend and contains no remote API base URL.
- Do not add analytics, telemetry or third-party scripts without documenting their data collection.
- Keep the published repository limited to generated website files, approved assets and relevant license notices.
- Never publish personal .plr files, backups, tokens, private keys or account data.

## Repository publishing token

PAGES_DEPLOY_TOKEN is a GitHub Actions secret used only by the private source repository to update the separate public website repository. Use a fine-grained PAT scoped to TFA-Terra-Edit-Web with Contents read/write and Metadata read permissions. Do not grant access to the private source repository unless required. Rotate or revoke the token if it is exposed.

## Asset redistribution

The Terraria texture pack, Andy Bold font and Terrasavr-derived category snapshot remain excluded until the owner verifies redistribution rights. Do not remove ignore rules to fill missing images. See ASSETS_AND_LICENSING.md.