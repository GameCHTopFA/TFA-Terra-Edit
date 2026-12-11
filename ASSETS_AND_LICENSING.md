# Assets and redistribution checklist

A public GitHub repository and a public web deployment distribute assets to other people. Keep the following boundaries in place.

## Assets excluded from Git

- assets/terraria/: extracted Terraria UI, item, player, armor and accessory textures. They remain on the development computer but are ignored by Git and the public Pages site. The files are owned by Re-Logic / their applicable rights holders. Do not publish them without permission.
- assets/Andy-Bold.ttf: its redistribution license has not been verified, so it is excluded. The Terra theme falls back to the included Kanit font until a redistributable font is supplied.
- data/terrasavr-categories.json: derived from the Terrasavr script at https://yal.cc/r/terrasavr/script.js. Redistribution terms for this extracted category dataset have not been verified, so it is excluded. The UI can fall back to its built-in category logic.
- data/references/: local research snapshots and downloaded source pages. These are not required application files and are excluded.

## Assets included with notices

- Kanit fonts are distributed under SIL Open Font License 1.1. Keep licenses/Kanit-OFL-1.1.txt with them.
- data/items.json is based on TEdit item metadata. Keep licenses/TEdit-MS-PL.txt and the attribution in THIRD_PARTY_NOTICES.md.
- The Gopheria compatibility subset and LZX dependency are MIT licensed. Keep their license files.
- TFA-owned logo, FCG appearance icons and other original UI assets may be included, assuming they are owned by the project owner.

## GitHub Pages publication

Only tracked and cleared assets are copied into the public site. The Pages workflow intentionally omits ignored Terraria textures, Andy Bold, the Terrasavr category snapshot, local reference downloads and backups. Some Terraria icons and character preview layers will therefore be missing until an approved replacement asset pack is provided.
## Before publishing a complete web version

1. Decide on a legally redistributable replacement or licensed source for the Terraria textures expected by the UI.
2. Verify the license or replace the Andy font.
3. Verify permission to redistribute the Terrasavr-derived category data, or keep the fallback grouping.
4. Add a root LICENSE for the original TFA Terra-Edit source only after the owner chooses its terms.
5. Review all new images, fonts, metadata and copied code before committing them.

The ignore rules are protective defaults, not legal advice. Do not remove them merely to make missing icons disappear.