(function() {
	const APP_ID = 'hex'
	const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><path fill="currentColor" d="M2 2h12v12H2zm2 2v2h2V4zm0 3v2h2V7zm0 3v2h2v-2zm3-6v2h2V4zm0 3v2h2V7zm0 3v2h2v-2zm3-6v8h2V4z"/></svg>'

	const fileNameOf = (node) => {
		if (!node) return ''
		if (node.basename) return node.basename
		if (node.name) return node.name
		if (node.path) {
			const parts = String(node.path).split('/')
			return parts[parts.length - 1] || ''
		}
		return ''
	}

	const isMarkdown = (node) => {
		const name = fileNameOf(node).toLowerCase()
		const mime = String(node?.mime || '').toLowerCase()
		return name.endsWith('.md') || name.endsWith('.markdown') || mime.includes('markdown')
	}

	const isFolder = (node) => String(node?.mime || '').startsWith('httpd/unix-directory')

	const buildUrl = (fileId, mode) => {
		if (window.OC?.generateUrl) {
			return window.OC.generateUrl(`/apps/${APP_ID}/open/${fileId}`) + `?mode=${encodeURIComponent(mode)}`
		}
		return `/index.php/apps/${APP_ID}/open/${fileId}?mode=${encodeURIComponent(mode)}`
	}

	const openPreview = (fileId, mode) => {
		window.location.assign(buildUrl(fileId, mode))
	}

	const getNodeFileId = (node, context) => {
		if (node?.fileid) return node.fileid
		if (node?.id) return node.id
		if (context?.fileInfoModel) {
			if (typeof context.fileInfoModel.get === 'function') {
				return context.fileInfoModel.get('id') || context.fileInfoModel.get('fileid')
			}
			return context.fileInfoModel.id || context.fileInfoModel.fileid
		}
		return null
	}

	const registerLegacyAction = () => {
		const legacy = window.OCA?.Files?.fileActions
		if (!legacy || typeof legacy.registerAction !== 'function') return false

		try {
			legacy.registerAction({
				name: 'hex_open_text_editor',
				displayName: 'Open with Text & Hex Editor',
				mime: 'all',
				permissions: window.OC?.PERMISSION_READ || 1,
				iconClass: 'icon-category-office',
				actionHandler: function(fileName, context) {
					const fileId = getNodeFileId(null, context)
					if (fileId) {
						openPreview(fileId, 'auto')
					}
				},
			})
			return true
		} catch (error) {
			console.error('[hex] legacy action registration failed', error)
			return false
		}
	}

	const ensureFilesRegistry = () => {
		window._nc_files_scope = window._nc_files_scope || {}
		window._nc_files_scope.v4_0 = window._nc_files_scope.v4_0 || {}
		const scope = window._nc_files_scope.v4_0
		scope.fileActions = scope.fileActions || new Map()
		if (!scope.registry) {
			scope.registry = new EventTarget()
			scope.registry.dispatchTypedEvent = function(name, event) {
				return this.dispatchEvent(event)
			}
		}
		return scope
	}

	const registerModernActions = () => {
		const scope = ensureFilesRegistry()
		// Nextcloud 30 to 32 keep actions in a plain array and pass nodes instead of a context object.
		const legacyActions = window._nc_fileactions = window._nc_fileactions || []

		const selectedNodes = (payload) => {
			if (Array.isArray(payload)) return payload
			if (Array.isArray(payload?.nodes)) return payload.nodes
			return payload ? [payload] : []
		}

		const selectedNode = (payload) => selectedNodes(payload)[0] || null

		// True when another app opens this file on click. "download" is only the Files fallback.
		const opensElsewhere = (args) => [...scope.fileActions.values(), ...legacyActions].some((action) => {
			if (action.id === 'download' || action.id.startsWith('hex-') || !action.default) return false
			try {
				return !action.enabled || Boolean(action.enabled(...args))
			} catch (error) {
				return false
			}
		})

		const makeAction = (id, label, mode, matcher, isDefault) => ({
			id,
			displayName: () => label,
			title: () => label,
			iconSvgInline: () => SVG,
			order: isDefault ? -100 : 30,
			default: isDefault ? "default" : undefined,
			enabled: (...args) => {
				const nodes = selectedNodes(args[0])
				return nodes.length === 1 && matcher(nodes[0], args)
			},
			exec: async (payload) => {
				const node = selectedNode(payload)
				const fileId = getNodeFileId(node, null)
				if (!fileId) return false
				openPreview(fileId, mode)
				return true
			},
		})

		const actions = [
			makeAction("hex-open-auto", "Open with Text & Hex Editor", "auto", (node, args) => !isFolder(node) && !opensElsewhere(args), true),
			makeAction("hex-open-menu", "Open with Text & Hex Editor", "auto", (node, args) => !isFolder(node) && opensElsewhere(args), false),
			makeAction("hex-edit-text", "Edit as text", "text", (node) => !isFolder(node), false),
			makeAction("hex-view-hex", "Open as hex", "hex", (node) => !isFolder(node), false),
			makeAction("hex-open-markdown", "Open as Markdown in Text & Hex Editor", "md", (node) => isMarkdown(node), false),
		]

		actions.forEach((action) => {
			if (!legacyActions.some(({ id }) => id === action.id)) {
				legacyActions.push(action)
			}
			if (!scope.fileActions.has(action.id)) {
				scope.fileActions.set(action.id, action)
				scope.registry.dispatchTypedEvent("register:action", new CustomEvent("register:action", { detail: action }))
			}
		})
	}

	const registerActions = () => {
		if (typeof window === 'undefined') return
		registerModernActions()
		registerLegacyAction()
	}

	const boot = () => {
		registerActions()
		let attempts = 0
		const timer = window.setInterval(() => {
			attempts += 1
			registerActions()
			if (attempts >= 20) {
				window.clearInterval(timer)
			}
		}, 1000)
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', boot, { once: true })
	} else {
		boot()
	}
})()
