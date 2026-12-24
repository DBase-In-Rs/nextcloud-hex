# Changelog

All notable changes to this project will be documented in this file.

This project follows a practical release log format. Version numbers should match `appinfo/info.xml`.

## 0.1.2 - 2026-12-24

### Added

- Support for Nextcloud 30 to 35.
- Hex editing: overwrite bytes by typing or pasting, undo with Ctrl+Z, and save. The file size does not change.
- `Open as hex` in the file menu for every file, and 1 MB blocks for browsing and editing large files.
- UTF-16 and UTF-8 BOM text files, such as PowerShell scripts, open as text and keep their encoding.
- Hex view with column headers, byte colors, linked hex/ASCII selection, value inspector, search and go to offset.
- Toolbar icons, Ctrl+S to save, and a warning when closing the page with unsaved changes.

### Changed

- App name is now `Text & Hex Editor`.

### Fixed

- Save sends one request instead of two, which could fail on a file lock and cause a false unsaved-changes warning.
- API errors return a JSON message with the correct status instead of a server error page.
- Clicking a file opens this editor only when no other Nextcloud app can open it. The editor stays available in the file menu.
- Text files are recognized by content, so files without a known extension open as text.
- Files read from slow or remote storage are no longer cut short.
- Saving is refused if the file changed since it was opened.
- Binary, legacy-encoded, truncated and read-only files can no longer be overwritten from text mode.
- Windows (CRLF) line endings are kept when saving.
- A blank first line in a text file is no longer dropped when the file is opened and saved.

## 0.1.1 - 2026-12-24

### Added

- Nextcloud Files action for opening files in the editor.
- Text mode for text-like files.
- Read-only hex preview mode for binary files.
- Text/Hex mode switching.
- Save support for text-like files.
- Back, close, undo, and unsaved-change confirmation controls.
- Full-screen editor overlay.
- App icon and GitHub community documentation.

### Changed

- App name updated to `Nextcloud Text & Hex Editor`.
- `.gpg` and `.pgp` are treated as binary by default.

### Notes

- Hex editing is not implemented; hex mode is read-only.
- Raw Nextcloud encryption payloads are detected and shown as unsupported.

