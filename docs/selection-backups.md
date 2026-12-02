# Selection backups

Save questions with the + button, then choose Export selection. The JSON file contains the format, version, and question numbers. It does not contain book text, responses, or account details.

Import selection adds valid question numbers to the current selection. Repeating a file is safe, and an empty file does not clear existing choices. Invalid JSON, unsupported versions, invalid question numbers, and files above 16 KB leave the current selection unchanged. Nothing is uploaded.

Browser storage can be blocked or full. The site then keeps choices for the current visit and warns that they need a backup before leaving. Export the selection, enable storage if appropriate, and import the backup in a later visit. Existing question links, filters, and printing continue to work.

Run `npm run check` and `npm test`. The independent browser journey uses complete public site data over loopback, blocks external requests, and checks desktop, mobile, keyboard import, reload, printing, malformed files, storage failure, and corrupt saved IDs. Run `node tests/browser-selection.cjs` with Playwright 1.65.2 and Chromium in an isolated test directory. The read-only review workflow performs these checks and stores screenshots and JSON evidence as an artifact.

Book, companion text, and cover rights remain as stated in the existing README. These code changes grant no additional content licence.
