<?php

declare(strict_types=1);

namespace OCA\Hex\Service;

use OCP\Files\File;
use OCP\Files\IRootFolder;
use OCP\IUserSession;

class PreviewService {
	private const MAX_BYTES = 1048576;
	private const BOMS = [
		'UTF-8 BOM' => "\xEF\xBB\xBF",
		'UTF-16LE' => "\xFF\xFE",
		'UTF-16BE' => "\xFE\xFF",
	];

	public function __construct(
		private IRootFolder $rootFolder,
		private IUserSession $userSession,
	) {
	}

	public function buildPreview(int $fileId, string $mode = 'auto', int $offset = 0): array {
		if ($fileId <= 0) {
			throw new \InvalidArgumentException('Invalid file id');
		}

		$file = $this->getFileById($fileId);
		$mimeType = $file->getMimeType();
		$fileName = $file->getName();
		[$content, $truncated] = $this->readFileChunk($file);
		if ($this->isEncryptedPayload($content)) {
			return [
				"fileId" => $fileId,
				"name" => $fileName,
				"mime" => $mimeType,
				"size" => $file->getSize(),
				"mode" => "encrypted",
				"editable" => false,
				"truncated" => $truncated,
				"message" => "This file still contains a Nextcloud encryption header. Hex cannot decrypt raw encrypted storage data.",
			];
		}

		$encoding = $this->detectEncoding($content, $truncated);
		$resolvedMode = $this->resolveMode($mode, $fileName, $mimeType, $content, $encoding !== null);
		$notice = $resolvedMode === 'hex'
			? $this->permissionReason($file)
			: $this->readOnlyReason($file, $truncated, $encoding);

		$result = [
			'fileId' => $fileId,
			'name' => $fileName,
			'mime' => $mimeType,
			'size' => $file->getSize(),
			'mode' => $resolvedMode,
			'truncated' => $truncated,
			'textLike' => $this->isTextLike($fileName, $mimeType),
			'editable' => $notice === null,
			'encoding' => $encoding,
			'etag' => $file->getEtag(),
			'notice' => $notice,
		];

		if ($resolvedMode === 'md') {
			$text = $this->decode($content, $encoding);
			$result['markdown'] = $text;
			$result['html'] = $this->renderMarkdown($text);
			return $result;
		}

		if ($resolvedMode === 'text') {
			$result['text'] = $this->decode($content, $encoding);
			return $result;
		}

		$offset = max(0, $offset);
		if ($offset > 0) {
			[$content] = $this->readFileChunk($file, $offset);
			if ($content === '') {
				throw new \InvalidArgumentException('Offset is past the end of the file');
			}
		}
		$result['offset'] = $offset;
		$result['blockSize'] = self::MAX_BYTES;
		$result['data'] = base64_encode($content);
		return $result;
	}

	public function saveText(int $fileId, string $content, string $etag = ''): array {
		if ($fileId <= 0) {
			throw new \InvalidArgumentException("Invalid file id");
		}

		$file = $this->getFileById($fileId);
		$fileName = $file->getName();
		if (!mb_check_encoding($content, 'UTF-8')) {
			throw new \InvalidArgumentException("Only UTF-8 text can be saved from this editor");
		}

		// Never overwrite content the text editor could not represent exactly.
		$this->assertUnchanged($file, $etag);
		[$current, $truncated] = $this->readFileChunk($file);
		$encoding = $this->detectEncoding($current, $truncated);
		$reason = $this->isEncryptedPayload($current)
			? 'File is still encrypted in storage'
			: $this->readOnlyReason($file, $truncated, $encoding);
		if ($reason !== null) {
			throw new \InvalidArgumentException($reason);
		}

		if ($this->isEncryptedPayload($content)) {
			throw new \InvalidArgumentException("Refusing to save raw Nextcloud encrypted payload");
		}

		$file->putContent($this->encode($content, $encoding));
		return [
			"fileId" => $fileId,
			"name" => $fileName,
			"size" => $file->getSize(),
			"etag" => $file->getEtag(),
			"saved" => true,
		];
	}

	/**
	 * Overwrite bytes in place. The file size never changes.
	 *
	 * @param array<array{offset: int, hex: string}> $edits
	 */
	public function saveBytes(int $fileId, array $edits, string $etag): array {
		$file = $this->getFileById($fileId);
		$reason = $this->permissionReason($file);
		if ($reason !== null) {
			throw new \InvalidArgumentException($reason);
		}
		if ($edits === [] || $etag === '') {
			throw new \InvalidArgumentException('Nothing to save');
		}
		$this->assertUnchanged($file, $etag);

		$source = $file->fopen('rb');
		$copy = fopen('php://temp', 'w+b');
		if (!is_resource($source) || !is_resource($copy)) {
			throw new \RuntimeException('Unable to open file');
		}
		$size = stream_copy_to_stream($source, $copy);
		fclose($source);
		// A short read must never replace the original file.
		if ($size === false || $size !== (int)$file->getSize()) {
			throw new \RuntimeException('Unable to read the whole file');
		}
		rewind($copy);
		if ($this->isEncryptedPayload((string)fread($copy, 64))) {
			throw new \InvalidArgumentException('File is still encrypted in storage');
		}

		foreach ($edits as $edit) {
			$offset = $edit['offset'] ?? null;
			$digits = $edit['hex'] ?? null;
			if (!is_int($offset) || !is_string($digits) || preg_match('/^(?:[0-9a-f]{2})+$/Di', $digits) !== 1) {
				throw new \InvalidArgumentException('Invalid byte edit');
			}
			$bytes = (string)hex2bin($digits);
			if ($offset < 0 || $offset + strlen($bytes) > $size) {
				throw new \InvalidArgumentException('Byte edit is outside the file');
			}
			fseek($copy, $offset);
			fwrite($copy, $bytes);
		}

		rewind($copy);
		$file->putContent($copy);
		return [
			'fileId' => $fileId,
			'size' => $size,
			'etag' => $file->getEtag(),
			'saved' => true,
		];
	}

	private function assertUnchanged(File $file, string $etag): void {
		if ($etag !== '' && $etag !== $file->getEtag()) {
			throw new \DomainException('This file changed since you opened it. Copy your changes and reload');
		}
	}

	private function getFileById(int $fileId): File {
		$user = $this->userSession->getUser();
		if ($user === null) {
			throw new \RuntimeException('Not authenticated');
		}

		$nodes = $this->rootFolder->getUserFolder($user->getUID())->getById($fileId);
		foreach ($nodes as $node) {
			if ($node instanceof File) {
				return $node;
			}
		}

		throw new \RuntimeException('File not found');
	}

	private function resolveMode(string $mode, string $fileName, string $mimeType, string $content, bool $isText): string {
		if (in_array($mode, ['hex', 'md', 'text'], true)) {
			return $mode;
		}

		// The content decides; a text-like name only helps with legacy 8-bit encodings.
		if (!$isText) {
			$legacyText = $this->isTextLike($fileName, $mimeType) && !$this->hasBinaryBytes($content);
			return $legacyText ? 'text' : 'hex';
		}

		$extension = strtolower(pathinfo($fileName, PATHINFO_EXTENSION));
		if ($extension === 'md' || $extension === 'markdown' || str_contains($mimeType, 'markdown')) {
			return 'md';
		}

		return 'text';
	}

	private function readOnlyReason(File $file, bool $truncated, ?string $encoding): ?string {
		if ($truncated) {
			return 'Read-only: file is over 1 MB, showing the first 1 MB as text';
		}
		if ($encoding === null) {
			return 'Read-only: not UTF-8 or UTF-16 text. Use Hex to edit bytes';
		}

		return $this->permissionReason($file);
	}

	private function permissionReason(File $file): ?string {
		return $file->isUpdateable() ? null : 'Read-only: you do not have permission to edit this file';
	}

	private function hasBinaryBytes(string $content): bool {
		return preg_match('/[\x00-\x08\x0E-\x1A\x1C-\x1F]/', $content) === 1;
	}

	/** Encoding the text editor can load and write back exactly, or null. */
	private function detectEncoding(string $content, bool $truncated): ?string {
		foreach (self::BOMS as $encoding => $bom) {
			if (str_starts_with($content, $bom)) {
				$body = substr($content, strlen($bom));
				if ($truncated && $encoding !== 'UTF-8 BOM') {
					$body = substr($body, 0, strlen($body) - strlen($body) % 2 - 2);
				}
				$charset = $encoding === 'UTF-8 BOM' ? 'UTF-8' : $encoding;
				if ($charset === 'UTF-8' && $truncated) {
					$body = mb_strcut($body, 0, strlen($body) - 4, 'UTF-8');
				}
				if (!mb_check_encoding($body, $charset)) {
					return null;
				}
				return $this->hasBinaryBytes(mb_convert_encoding($body, 'UTF-8', $charset)) ? null : $encoding;
			}
		}

		if ($truncated) {
			// The cut may fall inside a multi-byte character.
			$content = mb_strcut($content, 0, strlen($content) - 4, 'UTF-8');
		}

		return !$this->hasBinaryBytes($content) && mb_check_encoding($content, 'UTF-8') ? 'UTF-8' : null;
	}

	private function decode(string $content, ?string $encoding): string {
		if ($encoding === null) {
			return $this->toUtf8($content);
		}
		$body = substr($content, strlen(self::BOMS[$encoding] ?? ''));
		// Also replaces a character cut in half at the end of a truncated preview.
		return mb_convert_encoding($body, 'UTF-8', str_starts_with($encoding, 'UTF-8') ? 'UTF-8' : $encoding);
	}

	private function encode(string $text, string $encoding): string {
		$body = str_starts_with($encoding, 'UTF-8') ? $text : mb_convert_encoding($text, $encoding, 'UTF-8');
		return (self::BOMS[$encoding] ?? '') . $body;
	}

	private function isTextLike(string $fileName, string $mimeType): bool {
		$mimeType = strtolower($mimeType);
		if (str_starts_with($mimeType, 'text/')) {
			return true;
		}

		$knownTextMimes = [
			'application/json',
			'application/xml',
			'application/javascript',
			'application/x-javascript',
			'application/x-httpd-php',
			'application/x-sh',
			'application/x-shellscript',
			'application/yaml',
			'application/x-yaml',
			'application/toml',
			'application/x-powershell',
		];

		$knownTextExtensions = [
			'txt', 'log', 'ini', 'cfg', 'conf', 'config', 'env', 'json', 'xml', 'yaml', 'yml',
			'toml', 'csv', 'tsv', 'sql', 'ps1', 'psm1', 'psd1', 'sh', 'bash', 'zsh', 'fish',
			'php', 'js', 'ts', 'jsx', 'tsx', 'py', 'rb', 'pl', 'java', 'c', 'cc', 'cpp', 'h',
			'hpp', 'cs', 'go', 'rs', 'swift', 'kt', 'kts', 'scala', 'lua', 'r', 'bat', 'cmd',
			'properties', 'gradle', 'make', 'mk', 'dockerfile', 'gitignore', 'editorconfig',
			'md', 'markdown', 'html', 'css', 'scss', 'less', 'svg', 'tex', 'asc', 'pem', 'pub', 'key', 'priv', 'private', 'crt', 'cer', 'csr',
		];

		$extension = strtolower(pathinfo($fileName, PATHINFO_EXTENSION));
		if ($extension !== '' && in_array($extension, $knownTextExtensions, true)) {
			return true;
		}

		return in_array($mimeType, $knownTextMimes, true);
	}

	private function isEncryptedPayload(string $content): bool {
		return str_starts_with($content, "HBEGIN:oc_encryption_module:");
	}

	private function readFileChunk(File $file, int $offset = 0): array {
		$handle = $file->fopen('rb');
		if (!is_resource($handle)) {
			throw new \RuntimeException('Unable to open file');
		}

		try {
			if ($offset > 0 && fseek($handle, $offset) !== 0) {
				throw new \RuntimeException('Unable to read this part of the file');
			}
			// fread() may return less than requested on remote or encrypted storage.
			$content = stream_get_contents($handle, self::MAX_BYTES + 1);
		} finally {
			fclose($handle);
		}
		if ($content === false) {
			throw new \RuntimeException('Unable to read file');
		}

		$truncated = strlen($content) > self::MAX_BYTES;
		return [$truncated ? substr($content, 0, self::MAX_BYTES) : $content, $truncated];
	}

	private function toUtf8(string $content): string {
		if (mb_check_encoding($content, 'UTF-8')) {
			return $content;
		}

		return mb_convert_encoding($content, 'UTF-8', 'UTF-8, ISO-8859-1, Windows-1252');
	}

	private function renderMarkdown(string $markdown): string {
		$lines = preg_split('/\r\n|\r|\n/', $markdown) ?: [];
		$html = [];
		$inCode = false;
		$inList = false;
		$paragraph = [];

		$flushParagraph = static function () use (&$paragraph, &$html): void {
			if ($paragraph === []) {
				return;
			}
			$text = implode(' ', $paragraph);
			$html[] = '<p>' . self::inlineMarkdown($text) . '</p>';
			$paragraph = [];
		};

		foreach ($lines as $line) {
			if (preg_match('/^```/', $line) === 1) {
				$flushParagraph();
				if ($inList) {
					$html[] = '</ul>';
					$inList = false;
				}
				$html[] = $inCode ? '</code></pre>' : '<pre><code>';
				$inCode = !$inCode;
				continue;
			}

			if ($inCode) {
				$html[] = htmlspecialchars($line, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
				continue;
			}

			if (trim($line) === '') {
				$flushParagraph();
				if ($inList) {
					$html[] = '</ul>';
					$inList = false;
				}
				continue;
			}

			if (preg_match('/^(#{1,6})\s+(.*)$/', $line, $matches) === 1) {
				$flushParagraph();
				if ($inList) {
					$html[] = '</ul>';
					$inList = false;
				}
				$level = strlen($matches[1]);
				$html[] = sprintf('<h%d>%s</h%d>', $level, self::inlineMarkdown($matches[2]), $level);
				continue;
			}

			if (preg_match('/^[-*]\s+(.*)$/', $line, $matches) === 1) {
				$flushParagraph();
				if (!$inList) {
					$html[] = '<ul>';
					$inList = true;
				}
				$html[] = '<li>' . self::inlineMarkdown($matches[1]) . '</li>';
				continue;
			}

			if ($inList) {
				$html[] = '</ul>';
				$inList = false;
			}

			$paragraph[] = trim($line);
		}

		$flushParagraph();
		if ($inList) {
			$html[] = '</ul>';
		}
		if ($inCode) {
			$html[] = '</code></pre>';
		}

		return implode("\n", $html);
	}

	private static function inlineMarkdown(string $text): string {
		$escaped = htmlspecialchars($text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
		$escaped = preg_replace('/\*\*(.+?)\*\*/', '<strong>$1</strong>', $escaped) ?? $escaped;
		$escaped = preg_replace('/\*(.+?)\*/', '<em>$1</em>', $escaped) ?? $escaped;
		$escaped = preg_replace('/`(.+?)`/', '<code>$1</code>', $escaped) ?? $escaped;
		$escaped = preg_replace('/\[(.+?)\]\((https?:\/\/[^\s)]+)\)/', '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>', $escaped) ?? $escaped;
		return $escaped;
	}
}
