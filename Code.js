/**
 * GestaltBI Setup — Google Sheets add-on
 *
 * Reads the active sheet, infers a GestaltBI configuration scaffold
 * (structure / processing / modes / mapping / it / data.csv), bundles
 * it into a zip, and hands it back to the sidebar so the browser can
 * trigger a local download.
 *
 * The inference logic is a port of config-editor's CsvInferService and
 * uses the same geo / time tag heuristics so the resulting config is
 * directly editable in the Tauri app or consumable by gestaltbi-core.
 */

const MENU_TITLE = 'GestaltBI';

function onOpen(_e) {
  SpreadsheetApp.getUi()
    .createMenu(MENU_TITLE)
    .addItem('Generate setup…', 'showSidebar_')
    .addToUi();
}

function showSidebar_() {
  const html = HtmlService.createHtmlOutputFromFile('Sidebar')
    .setTitle('GestaltBI Setup')
    .setWidth(420);
  SpreadsheetApp.getUi().showSidebar(html);
}

/**
 * Sidebar entry point — returns just the structure preview so the user
 * can confirm the inference looks right before building the bundle.
 */
function previewSetup() {
  const sheet = SpreadsheetApp.getActiveSheet();
  const setup = inferFromSheet_(sheet);
  return {
    sheetName: sheet.getName(),
    rows: setup.rowCount,
    columns: setup.structure.columns.map((c, i) => ({
      code: c.column,
      type: c.type,
      tags: c.tags,
      label: setup.labels[c.column],
      header: setup.inferred[i].rawHeader,
    })),
  };
}

/**
 * Build the six-file zip bundle and return base64 + filename for the
 * sidebar to download. The download is triggered client-side because
 * Apps Script can't write to the user's filesystem directly.
 */
function buildBundle() {
  const sheet = SpreadsheetApp.getActiveSheet();
  const setup = inferFromSheet_(sheet);

  const blobs = [
    jsonBlob_('structure.json', setup.structure),
    jsonBlob_('processing.json', setup.processing),
    jsonBlob_('modes.json', setup.modes),
    jsonBlob_('mapping.json', setup.mapping),
    jsonBlob_('it.json', setup.labels),
    Utilities.newBlob(setup.dataCsv, 'text/csv', 'data.csv'),
  ];

  const slug = setup.structure.name || 'gestaltbi-config';
  const zip = Utilities.zip(blobs, slug + '.zip');

  return {
    filename: slug + '.zip',
    base64: Utilities.base64Encode(zip.getBytes()),
    rows: setup.rowCount,
    columns: setup.structure.columns.length,
  };
}

function jsonBlob_(name, obj) {
  return Utilities.newBlob(JSON.stringify(obj, null, 2), 'application/json', name);
}
