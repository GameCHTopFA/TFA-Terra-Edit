# TFA Terra-Edit Web

Public static release of TFA Terra-Edit, hosted on **Vercel Hobby ($0)** for personal, non-commercial use.

## Live deployment

Import this repository into Vercel:

https://vercel.com/new/import?repository-url=https%3A%2F%2Fgithub.com%2FGameCHTopFA%2FTFA-Terra-Edit-Web

Vercel project settings:
- Framework Preset: Other
- Root Directory: ./
- Build Command: leave empty
- Output Directory: ./
- Install Command: leave empty
- Production Branch: main

This repository is already a static build. Vercel only needs to publish the files in the repository root; no build server, database or paid compute is required.

## Runtime and privacy

The Go parser and exporter run as WebAssembly inside the visitor's browser. Player-file bytes are read into browser memory and are not uploaded to an application API.

## Load local Terraria textures

The public release intentionally omits extracted Terraria textures. To use full item icons and character previews, open **Settings → Load local textures** and select a locally available assets/terraria folder. The browser stores the selected files in IndexedDB on that device; files are not uploaded. Without a local texture pack, fallback icons are shown instead of broken-image placeholders.
## Source separation

- Private source: https://github.com/GameCHTopFA/TFA-Terra-Edit
- Public website: https://github.com/GameCHTopFA/TFA-Terra-Edit-Web

The public repository contains only generated static files, WASM, the Go runtime, approved assets and third-party notices. Full Go source, tests, build scripts, backups and private .plr files remain in the private source repository.

## Assets

Terraria textures extracted from the game, Andy Bold and the Terrasavr-derived category data remain excluded until redistribution rights are confirmed. Some item icons and character preview layers may therefore be incomplete.

See SECURITY.md, ASSETS_AND_LICENSING.md and THIRD_PARTY_NOTICES.md.