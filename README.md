# gestaltbi-sheets-addon

Google Sheets add-on that infers a [GestaltBI](https://github.com/GestaltBI) configuration from the active sheet and downloads it as a six-file zip — same layout consumed by `gestaltbi-core` (`/gh/<org>/<repo>`) and the Tauri [`config-editor`](https://github.com/GestaltBI/config-editor).

```
gestaltbi-config.zip
├── structure.json   # column codes · types · geo/time tags
├── processing.json  # clear → format → globalfilter → localfilter
├── modes.json       # empty — author in config-editor
├── mapping.json     # sheet header → column code
├── it.json          # column code → human label (Title Case)
└── data.csv         # your sheet, exported
```

## What gets inferred

- **types** — Sheets already types each cell (`Date`, `number`, `boolean`, string), so column types are read directly. String columns that *look* like ISO dates or numbers are still detected.
- **geo / time tags** — column-name heuristics in IT and EN: `lat`, `lng`, `city`/`comune`/`città`, `region`/`regione`, `country`/`paese`/`nazione`, `street`/`via`/`indirizzo`, `cap`/`postcode`/`zip`, `province`/`provincia`, `data`/`date`/`timestamp`/`when`.
- **codes** — snake_case ASCII derived from the header.
- **labels** — Title Case derived from the header.

Nothing is inferred for `processing.json` beyond the four-stage canonical chain — the heavy ops (`geocode`, `regionify`, `aggregate`, …) need the structure to exist first, so you wire them up afterwards in `config-editor`. `modes.json` is left as `[]` for the same reason.

## Install (manual paste — fastest)

1. Open the spreadsheet you want the config from.
2. **Extensions → Apps Script** opens the script editor in a new tab.
3. Copy each of `appsscript.json`, `Code.js`, `Inference.js`, `Sidebar.html` into a file of the same name in the script editor. The `appsscript.json` may be hidden — toggle **Project Settings → Show "appsscript.json" manifest file in editor**.
4. Save (⌘/Ctrl-S). Close the script editor.
5. Reload the spreadsheet. A new **GestaltBI → Generate setup…** menu appears next to *Extensions*.
6. The first time you click it, Google asks you to authorize the script (it needs access to the active spreadsheet and to draw a sidebar — nothing else).

## Install (`clasp` — for repeated edits)

[`clasp`](https://github.com/google/clasp) lets you push from the command line:

```sh
npm install -g @google/clasp
clasp login

# Inside this directory:
clasp create --type sheets --title "GestaltBI Setup" --rootDir .
# That writes .clasp.json with the new scriptId; safe to commit.

clasp push
clasp open
```

Then in the bound spreadsheet, reload and use the new menu.

## Use

1. Open the sheet whose first row is your headers.
2. **GestaltBI → Generate setup…** opens the sidebar with an inference preview.
3. Sanity-check column types and tags. **Refresh** re-runs against the current selection.
4. **Download ZIP** — the bundle drops into your browser's downloads folder.
5. Drop the unzipped folder into `config-editor` (Open → Local folder), or commit it to a fresh `/gh/<org>/<repo>` path and load it in the GestaltBI client.

## Multi-sheet workbooks

The add-on reads whichever sheet is active at the moment you click **Generate setup…**. Configs are 1:1 with a sheet, so to bundle multiple datasets, switch sheets and re-download.

## Limits

- Apps Script caps execution time at 6 minutes; sheets up to ~100k rows export comfortably under that. Past that, prefer exporting to CSV manually and using the Tauri editor's drop-zone.
- The download path is the browser's, not Drive — Apps Script can't reach the user's filesystem directly. The sidebar builds the zip in-memory, base64-encodes it, and the client constructs a Blob and clicks a hidden `<a download>`.

## License

MIT
