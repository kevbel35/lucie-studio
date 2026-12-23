import path from 'node:path';
import {fileURLToPath} from 'node:url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const STUDIO_ASSETS = ['index.html', 'core.js', 'photos.js', 'queue.js', 'studio.js', 'studio.css', 'lucie-ui.js', 'lucie.css', 'zip-worker.js', 'offers.mjs', 'suivi.mjs', 'suivi-data.mjs', 'suivi-ecriture.mjs', 'suivi-gestes.mjs', 'suivi-registres.mjs', 'suivi-dossiers.mjs', 'relay-client.mjs', 'offer-messages.mjs', 'sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
export const PUBLICATION_RUNTIME = ['manifest.json', 'background.js', 'atelier.html', 'atelier.mjs', 'style.css', 'core.mjs', 'db.mjs', 'delivery.mjs', 'dom.js', 'drive-import.mjs', 'drive-online.mjs', 'drive-search.mjs', 'follow.mjs', 'google-session.mjs', 'inbox-dom.js', 'inbox.mjs', 'legacy.mjs', 'lucie-ui.js', 'lucie.css', 'messaging.mjs', 'messaging-panel.mjs', 'negotiation.mjs', 'offer-dom.js', 'offer-messages.mjs', 'relay.mjs', 'relay-client.mjs', 'send-log.mjs', 'stock.mjs', 'today.mjs', 'ui.mjs'];
export const PUBLICATION_FILES = [...PUBLICATION_RUNTIME, 'LIRE-MOI.md', 'CONNEXION-GOOGLE.md', 'IMPORT-DRIVE.md'];
