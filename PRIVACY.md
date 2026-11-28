# Foundryline Loadouts Privacy Policy

Last updated 28 November 2026.

This policy covers the Foundryline Loadouts browser extension for Chrome and Firefox. The extension helps you bring saved SPViewer ship builds into a Foundryline project.

## What the extension reads and stores

When you click **Load** in the SPViewer tab, the extension reads the loadouts SPViewer has saved in your browser. It keeps the information needed for the import: build names, source record IDs when available, ship and component identifiers, equipment slots and mounts, and the game version and channel when available. The extension checks the active tab's address to decide which action to offer and where to send your selection.

The extension keeps the most recent successful load and your selection in its local browser storage. It uses these data solely to display your saved builds and prepare the imports you request.

## What goes to Foundryline

When you click **Add to Project**, the extension passes your selected loadouts to the active Foundryline tab. The supported destinations are `https://foundryline.anvilgrove.de` and the local development address `https://localhost:7143`.

To show the import preview, the Foundryline website sends the ship class, available game version and channel, and equipment-slot choices for the build you are reviewing to its server for catalog matching. Confirming the import saves the ship goal and your selected blueprint and mount choices in the project you choose. The [Foundryline website privacy policy](https://foundryline.anvilgrove.de/datenschutz) covers the website's handling of accounts and project data.

## How to remove data or contact us

Click **Clear local loadouts** to remove the extension's saved copy and selection. For saved SPViewer builds or goals already imported into a project, use the controls on the respective website.

For privacy questions or requests about your personal data, contact Simon Voßmann at [info@anvilgrove.de](mailto:info@anvilgrove.de).
