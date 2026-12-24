# Text & Hex Editor for Nextcloud

[![Nextcloud App Store](https://img.shields.io/badge/Nextcloud%20App%20Store-Text%20%26%20Hex%20Editor-0082c9.svg?logo=nextcloud&logoColor=white)](https://apps.nextcloud.com/apps/hex)
[![License: AGPL-3.0-or-later](https://img.shields.io/badge/license-AGPL--3.0--or--later-blue.svg)](LICENSE)
[![Nextcloud 30-35](https://img.shields.io/badge/Nextcloud-30--35-0082c9.svg)](https://nextcloud.com/)
[![PHP 8.2+](https://img.shields.io/badge/PHP-8.2%2B-777bb4.svg)](composer.json)
[![Repository](https://img.shields.io/badge/GitHub-DBase--In--Rs%2Fnextcloud--hex-181717.svg)](https://github.com/DBase-In-Rs/nextcloud-hex)

Text & Hex Editor adds a file action for opening files directly inside Nextcloud as either editable text or in a hex editor.

It is designed for administrators and power users who need to inspect unknown files, shell scripts, keys, certificates, logs, configuration files, and binary payloads without downloading them first.

![Hex editor](docs/screenshots/hex-editor.png)

![Text editor](docs/screenshots/text-editor.png)

## Features

- Open unknown files from the Files app.
- Edit text-like files in a full-screen editor.
- Save text changes through the Nextcloud file API.
- Switch between Text and Hex modes from the editor toolbar.
- View and overwrite bytes of any file, with search, go to offset and a value inspector.
- Warn before discarding unsaved changes.
- Detect raw Nextcloud encryption payload headers and avoid showing them as normal text.
- Support common text/key file extensions such as `.txt`, `.log`, `.json`, `.xml`, `.yaml`, `.ps1`, `.sh`, `.asc`, `.pem`, `.key`, `.priv`, `.crt`, `.csr`, and source files.

## Current Scope

Clicking a file opens this editor when no other Nextcloud app can open it. For all other files, use the file menu.

Text mode edits UTF-8 and UTF-16 (with BOM) files up to 1 MB. Hex mode overwrites bytes in place; inserting and removing bytes is not supported.

Files that still contain a raw Nextcloud server-side encryption header, such as `HBEGIN:oc_encryption_module`, must be repaired or migrated in Nextcloud storage. This app reads through the Nextcloud file API and does not bypass the platform encryption layer.

## Requirements

- Nextcloud 30 to 35
- PHP 8.2 or newer
- Access to install a local/custom Nextcloud app

## Installation

### From the Nextcloud App Store

Get it from the store: **[apps.nextcloud.com/apps/hex](https://apps.nextcloud.com/apps/hex)**

In your Nextcloud, open **Apps** as an administrator, search for `Text & Hex Editor` and click **Download and enable**. Nextcloud then also offers updates.

### From a GitHub release

Run these commands on the server. Change `/var/www/nextcloud` and `www-data` if your setup differs.

```bash
VERSION=0.1.2
cd /tmp
curl -fLO https://github.com/DBase-In-Rs/nextcloud-hex/releases/download/v$VERSION/hex-$VERSION.tar.gz
curl -fLO https://github.com/DBase-In-Rs/nextcloud-hex/releases/download/v$VERSION/hex-$VERSION.tar.gz.sha256
sha256sum -c hex-$VERSION.tar.gz.sha256

sudo tar xzf hex-$VERSION.tar.gz -C /var/www/nextcloud/apps
sudo chown -R www-data:www-data /var/www/nextcloud/apps/hex
cd /var/www/nextcloud
sudo -u www-data php occ app:enable hex
sudo -u www-data php occ integrity:check-app hex
```

The last command prints nothing if the signature is valid.

### Updating a GitHub install

Move the old folder out of `apps` first, because leftover files fail the signature check:

```bash
sudo mv /var/www/nextcloud/apps/hex /tmp/hex-old
```

Then repeat the steps above and finish with:

```bash
sudo -u www-data php occ upgrade
```

If the old version still runs, reload PHP-FPM or your web server to clear OPcache.

## Development Install

For local development, keep the repository in `apps/hex`:

```bash
cd /var/www/nextcloud/apps/hex
git status
```

Useful checks:

```bash
php -l lib/Service/PreviewService.php
php -l lib/Controller/ContentController.php
node --check js/hex-main.js
node --check js/editor.js
```

Nextcloud status check:

```bash
cd /var/www/nextcloud
sudo -u www-data php occ status
```

## Usage

1. Open the Nextcloud Files app.
2. Select a file or open the file action menu.
3. Choose `Open with Text & Hex Editor`, `Edit as text` or `Open as hex`.
4. Use the toolbar:
   - `Back`: return to the previous page.
   - `X`: close the editor.
   - `Text`: reload the file in text mode.
   - `Hex`: reload the file in hex mode.
   - `Undo`: revert all unsaved changes.
   - `Save`: save changes (Ctrl+S).

If you changed a file and try to leave or switch modes, the app asks for confirmation before discarding unsaved changes.

## Releasing

See [docs/PUBLISHING.md](docs/PUBLISHING.md).

## Security

Please do not report security issues in public GitHub issues. See [SECURITY.md](SECURITY.md).

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

This project is licensed under the GNU Affero General Public License v3.0 or later. See [LICENSE](LICENSE).
