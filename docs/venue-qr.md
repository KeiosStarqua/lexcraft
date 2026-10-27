# Table QR codes for venues

How to make and print the table QR codes for the temporary demo rooms (plan `docs/plans/2026-10-27-demo-room-join.md`, R5). A guest scans the QR at a table, types a nickname, and sees or creates a two-player room for that venue.

## Make the QR images

```bash
bun install
bun scripts/table-qr.ts beer-house T01 T02 T03 T04 T05 T06 T07
```

- Writes one SVG per table to `qr/<venue>-<table>.svg` (for example `qr/beer-house-T07.svg`). `qr/` is git-ignored: regenerate instead of committing.
- Prints the URL each QR encodes: `https://lexcraft.openfarmgroup.com/rooms?venue=beer-house&table=T07`.
- `--origin https://host` encodes another origin (for example a staging host). Do not print production QRs with it.
- Repeated tables are written once. Any invalid label stops the run before a file is written.

## Naming

- `venue`: 1–32 characters, `a-z 0-9 -` (lowercase). Beer House is `beer-house`.
- `table`: 1–8 characters, `A-Z a-z 0-9 -`. Use the venue's own table numbers, zero-padded so they sort: `T01`…`T12`.
- Labels are display and grouping only, not authentication. A table QR never expires; the same sticker works every night. Do not change a table label after printing.

## Print

- Print each SVG at **at least 5 × 5 cm** (the quiet zone is included in the image). Use 7 × 7 cm or more for a table-top stand or a table with dim light.
- Black on white only. Do not recolour, invert, add a logo over the code, or stretch it. Matte stock or lamination without glare.
- Put the table label (`T07`) under the code in plain text so staff can match stickers to tables.
- Suggested caption, Vietnamese first: "Quét để chơi Lexcraft với bạn cùng bàn" / "Scan to play Lexcraft with a friend".
- Suggested small print: "Chỉ cần một biệt danh. Không thu thập thông tin cá nhân." / "Only a nickname. No personal data."
- Wording rule (research brief): the sign and staff only invite people to play a word game. No stakes, no prizes, no "cược", no money or drinks tied to a result. Any treat between players is their own social agreement and is not recorded or checked by Lexcraft.

## Check before a night

1. Scan one printed code with the phone's stock camera app. It must open `/rooms?venue=beer-house&table=T07` and show the "Beer House · Table T07" chip.
2. Scan with a second phone at the same table and confirm it lists the first phone's room.
3. Redeploying `lexcraft-rooms` ends live games: do it outside venue hours (`docs/deploy.md`).
