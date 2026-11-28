# Foundryline Loadouts

The toolbar popup keeps a local copy of SPViewer builds and sends the selection to a Foundryline import preview.

## Build and install

Use Node.js 22 or newer.

```sh
npm ci
npm test
npm run build
```

- In Chrome 106+, open `chrome://extensions`, enable **Developer mode**, then **Load unpacked** and choose `dist/chrome`.
- In Firefox 153+, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `dist/firefox/manifest.json`. Firefox removes temporary add-ons on restart. A persistent installation outside development requires a signed Firefox package.

The build also writes `dist/foundryline-extension-<version>-chrome.zip` and `dist/foundryline-extension-<version>-firefox.zip`. The version comes from [package.json](package.json). Publish a release from a tagged commit and record that commit alongside the resulting archives.

## Use

1. Save a build in [SPViewer](https://www.spviewer.eu/). In the same tab, open the extension and click **Load**.
2. Choose which builds to send. Open Foundryline and select **Add to Project**. The supported destinations are `https://foundryline.anvilgrove.de` and the Aspire host at `https://localhost:7143`.
3. Review and confirm the import in Foundryline when its receiver is available. The popup reports whether the page accepted the preview.

**Clear local loadouts** clears the extension copy. SPViewer retains its saved builds. A failed refresh keeps the last successful copy.

## Verification

The tests compare a synthetic SPViewer-shaped fixture against the [version 1 offer fixture](fixtures/loadout-import-offer.v1.json). It covers distinct same-type slots, an explicit empty slot, an omitted slot and a replacement mount with a nested hardpoint. The IndexedDB database, store and compression format were checked against SPViewer's published browser code. The fixture still needs confirmation against sanitized records saved by the live SPViewer UI.

After building, set `CHROME_FOR_TESTING` to a recent Chrome for Testing executable and run `npm run test:chrome`. The smoke test opens the packaged popup through the toolbar action in an isolated test profile. It uses fixture pages for both origins and writes popup screenshots to `dist/screenshots/`.

For a release, repeat the popup flow on Chrome and Firefox with real SPViewer builds. Check that a different origin has no tab action, that a missing receiver times out, and that the authenticated Foundryline development stack accepts a selected build and creates a single ShipGoal only after confirmation.

## Store disclosures

- **activeTab** gives temporary access to the current tab after the user opens the toolbar popup.
- **scripting** reads the active SPViewer top frame on **Load** and delivers the selected builds to the active Foundryline top frame on **Add to Project**.
- **storage** keeps the most recent normalized snapshot and the current selection in extension-local browser storage. No sync or analytics are used.
- Delivery is a user-triggered message inside an approved Foundryline tab. Any account selection, authentication or project write occurs in Foundryline after user confirmation.

[Foundryline import specification](https://github.com/Granock/Foundryline/blob/docs/spviewer-loadout-import/docs/SPVIEWER-LOADOUT-IMPORT.md)
