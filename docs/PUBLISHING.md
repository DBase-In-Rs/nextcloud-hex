# Publishing

This document is a release checklist for publishing Text & Hex Editor.

## Pre-Release Checklist

From the app directory:

```bash
cd /var/www/nextcloud/apps/hex
git status
php -l lib/Service/PreviewService.php
php -l lib/Controller/ContentController.php
php -l lib/Controller/ViewController.php
php -l templates/view.php
node --check js/hex-main.js
node --check js/editor.js
```

From the Nextcloud root:

```bash
cd /var/www/nextcloud
sudo -u www-data php occ status
sudo -u www-data php occ app:list | grep hex
```

Confirm:

- `maintenance: false`
- `needsDbUpgrade: false`
- The app version in `appinfo/info.xml` is the intended release version.
- The README and changelog mention the same version.
- No unrelated files outside `apps/hex` are included.

## GitHub Release

```bash
cd /var/www/nextcloud/apps/hex
git add .
git commit -m "Prepare first release"
git tag v0.1.2
git push origin main
git push origin v0.1.2
```

Adjust the branch name if the repository uses another default branch.

## Signed Archive

Keep `hex.key` outside the repository, for example in `~/.nextcloud/certificates`. Extract a clean copy of the tag, sign it with `occ`, then pack it:

```bash
git archive --format=tar --prefix=hex/ v0.1.2 -- . ':!.github' ':!.gitignore' ':!docs' ':!appinfo/app.php.disabled' | tar xf - -C /tmp
php occ integrity:sign-app --privateKey=$HOME/.nextcloud/certificates/hex.key --certificate=$HOME/.nextcloud/certificates/hex.crt --path=/tmp/hex
tar czf hex-0.1.2.tar.gz --owner=0 --group=0 -C /tmp hex
sha256sum hex-0.1.2.tar.gz > hex-0.1.2.tar.gz.sha256
openssl dgst -sha512 -sign ~/.nextcloud/certificates/hex.key hex-0.1.2.tar.gz | openssl base64 -A > hex-0.1.2.tar.gz.sig
```

Attach all three files to the GitHub release.

## Nextcloud App Store

Store page: <https://apps.nextcloud.com/apps/hex>

1. Sign in at <https://apps.nextcloud.com>.
2. Register the app once at <https://apps.nextcloud.com/developer/apps/new>. Paste the contents of `hex.crt` and the output of:

   ```bash
   echo -n "hex" | openssl dgst -sha512 -sign ~/.nextcloud/certificates/hex.key | openssl base64
   ```

3. For each release, open <https://apps.nextcloud.com/developer/apps/releases/new>. Enter the GitHub download URL of the `.tar.gz` and the contents of the `.sig` file.

Never replace the archive of a published release: the store signature would no longer match. Publish a new version instead.

## Store Metadata Draft

Short description:

> Edit text files and inspect binary files as hex inside Nextcloud.

Long description:

> Text & Hex Editor adds file actions for opening files as editable text or in a hex editor. It supports text-like configuration, script, key, certificate, and log files, provides Text/Hex switching, save, undo, close/back controls, and warns before discarding unsaved changes.

Categories:

- files
- office
- tools

