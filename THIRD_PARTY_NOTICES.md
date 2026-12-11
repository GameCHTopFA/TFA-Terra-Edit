# Third-party notices

This file records third-party components and data used by TFA Terra-Edit. Keep their license files when copying, building or redistributing the project.

## Go WebAssembly runtime
- Bundled file: wasm_exec.js (copied from the Go 1.25.5 distribution).
- License: Go's BSD-style license; full text: licenses/Go-BSD-3-Clause.txt.
## Gopheria parser and XNB decoder
- Upstream: https://gitlab.com/nicolaw/gopheria
- Vendored compatibility subset: third_party/gopheria/
- Upstream revision: d779bdef05221d094c66625e77af5d7d7e4baf9e
- License: MIT; full text: licenses/Gopheria-MIT.txt and third_party/gopheria/LICENSE.
- Only packages needed by this application are included. The original project remains the work of its respective authors.

## LZX decoder
- Upstream: https://github.com/secDre4mer/lzx
- License: MIT; full text: licenses/LZX-MIT.txt.

## TEdit-derived item metadata
- data/items.json is based on TEdit: https://github.com/TEdit/Terraria-Map-Editor
- TEdit uses the Microsoft Public License (MS-PL).
- Full license text: licenses/TEdit-MS-PL.txt.

## Kanit typeface
- Bundled files: assets/Kanit-*.ttf
- Upstream: https://github.com/cadsondemak/kanit
- License: SIL Open Font License 1.1 (OFL-1.1).
- Full license text: licenses/Kanit-OFL-1.1.txt.

## Terraria game textures
The files normally found under assets/terraria/ are extracted from a local Terraria installation. They are not included in this public source tree or Docker image. They are owned by Re-Logic / the applicable rights holders. Do not redistribute them without the necessary permission.

## Local-only assets and datasets
- assets/Andy-Bold.ttf: excluded until its redistribution license is verified.
- data/terrasavr-categories.json: excluded until redistribution terms for the source-derived category dataset have been verified. Recorded source: https://yal.cc/r/terrasavr/script.js
- data/references/: local research snapshots and extracted source pages; not application source and not part of the public repository.

## TFA Terra-Edit original work
No root LICENSE is included yet. The owner must choose and add a license before granting others permission to reuse the original TFA Terra-Edit source. Third-party licenses above remain applicable regardless of the future project license.