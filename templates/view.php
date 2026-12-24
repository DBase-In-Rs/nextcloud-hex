<?php
script('hex', 'editor');
style('hex', 'editor');

$icon = static function (string $paths): void {
	print_unescaped('<svg class="hex-icon" viewBox="0 0 24 24" aria-hidden="true">' . $paths . '</svg>');
};
?>
<div id="hex-viewer"
	data-file-id="<?php p($_['fileId']); ?>"
	data-mode="<?php p($_['mode']); ?>"
	data-api-url="<?php p($_['urlGenerator']->linkToRoute('hex.content.get', ['fileId' => (int) $_['fileId']])); ?>"
	data-bytes-url="<?php p($_['urlGenerator']->linkToRoute('hex.content.saveBytes', ['fileId' => (int) $_['fileId']])); ?>">
	<div class="hex-bar">
		<button id="hex-back" class="hex-button" type="button" title="Back to files"><?php $icon('<path d="M19 12H5M11 6l-6 6 6 6"/>'); ?><span>Back</span></button>
		<div class="hex-title">
			<h1 id="hex-name">Text &amp; Hex Editor</h1>
			<p id="hex-meta">Loading…</p>
		</div>
		<div class="hex-group" role="group" aria-label="View mode">
			<button id="hex-mode-text" class="hex-button" type="button" title="Show as text"><?php $icon('<path d="M5 6h14M5 10h14M5 14h9M5 18h11"/>'); ?><span>Text</span></button>
			<button id="hex-mode-hex" class="hex-button" type="button" title="Show as hex"><?php $icon('<path d="M4 5h4v4H4zM10 5h4v4h-4zM16 5h4v4h-4zM4 15h4v4H4zM10 15h4v4h-4zM16 15h4v4h-4z"/>'); ?><span>Hex</span></button>
		</div>
		<div id="hex-edit-tools" class="hex-tools" hidden>
			<button id="hex-undo" class="hex-button" type="button" title="Discard unsaved changes" disabled><?php $icon('<path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6"/>'); ?><span>Undo</span></button>
			<button id="hex-save" class="hex-button hex-button--primary" type="button" title="Save (Ctrl+S)" disabled><?php $icon('<path d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6"/>'); ?><span>Save</span></button>
		</div>
		<div id="hex-hex-tools" class="hex-tools" hidden>
			<form id="hex-find-form" class="hex-field">
				<?php $icon('<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>'); ?>
				<input id="hex-find" type="text" placeholder="Find text or 4D 5A" aria-label="Find text or hex bytes" autocomplete="off" spellcheck="false">
			</form>
			<form id="hex-goto-form" class="hex-field hex-field--short">
				<?php $icon('<path d="M4 12h13M12 7l5 5-5 5M20 5v14"/>'); ?>
				<input id="hex-goto" type="text" placeholder="Offset, 1F0" aria-label="Go to hexadecimal offset" autocomplete="off" spellcheck="false">
			</form>
			<button id="hex-prev" class="hex-button hex-button--icon" type="button" title="Previous 1 MB" aria-label="Previous 1 MB" hidden><?php $icon('<path d="M15 6l-6 6 6 6"/>'); ?></button>
			<button id="hex-next" class="hex-button hex-button--icon" type="button" title="Next 1 MB" aria-label="Next 1 MB" hidden><?php $icon('<path d="M9 6l6 6-6 6"/>'); ?></button>
		</div>
		<button id="hex-close" class="hex-button hex-button--icon" type="button" title="Close" aria-label="Close"><?php $icon('<path d="M6 6l12 12M18 6L6 18"/>'); ?></button>
	</div>
	<div id="hex-content" class="hex-content" role="main"></div>
	<div class="hex-footer">
		<span id="hex-status" role="status"></span>
		<span id="hex-inspector"></span>
	</div>
</div>
