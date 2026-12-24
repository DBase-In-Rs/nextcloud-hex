(function() {
	const ROW = 16
	const ROW_HEIGHT = 22
	const byId = (id) => document.getElementById(id)
	const hex = (value, width) => value.toString(16).toUpperCase().padStart(width, '0')

	let root = null
	let editable = false
	let dirty = false
	let originalText = ''
	let etag = ''
	let busy = false
	// Aborting it removes the listeners of the view being replaced.
	let view = null
	// Set by the active view.
	let save = null
	let revert = null

	const setStatus = (message) => { byId('hex-status').textContent = message || '' }

	const setDirty = (value) => {
		dirty = value
		byId('hex-save').disabled = !editable || !dirty
		byId('hex-undo').disabled = !editable || !dirty
	}

	const confirmDiscard = () => !dirty || window.confirm('You have unsaved changes. Discard them?')

	const leave = () => {
		if (busy || !confirmDiscard()) return
		dirty = false
		if (window.history.length > 1) {
			window.history.back()
		} else {
			window.location.assign(window.OC.generateUrl('/apps/files'))
		}
	}

	const request = async (url, options = {}) => {
		const response = await fetch(url, {
			credentials: 'same-origin',
			...options,
			headers: { Accept: 'application/json', requesttoken: window.OC?.requestToken || '', ...options.headers },
		})
		let data
		try {
			data = await response.json()
		} catch (error) {
			throw new Error('Server returned an invalid response')
		}
		if (!response.ok) throw new Error(data.message || 'Request failed')
		return data
	}

	// Loads the file in place. On failure the current view and its changes stay as they are.
	const openMode = async (mode) => {
		if (busy || !confirmDiscard()) return
		busy = true
		setStatus('Loading…')
		try {
			const data = await request(`${root.dataset.apiUrl}?mode=${encodeURIComponent(mode)}`)
			if (data.mode === 'encrypted') throw new Error(data.message)
			view?.abort()
			view = new AbortController()
			const content = document.createElement('div')
			content.id = 'hex-content'
			content.className = 'hex-content'
			content.setAttribute('role', 'main')
			byId('hex-content').replaceWith(content)
			byId('hex-edit-tools').hidden = true
			byId('hex-hex-tools').hidden = true
			byId('hex-inspector').textContent = ''

			editable = Boolean(data.editable)
			etag = data.etag
			setDirty(false)
			const isHex = data.mode === 'hex'
			byId('hex-name').textContent = byId('hex-name').title = data.name
			byId('hex-meta').textContent = `${data.mime} · ${Number(data.size).toLocaleString('en')} bytes`
			byId('hex-mode-hex').setAttribute('aria-pressed', String(isHex))
			byId('hex-mode-text').setAttribute('aria-pressed', String(!isHex))
			if (isHex) showHex(data)
			else showText(data)

			const url = new URL(window.location.href)
			url.searchParams.set('mode', data.mode)
			window.history.replaceState(window.history.state, '', url)
		} catch (error) {
			setStatus(error.message || 'Unable to load file')
			if (view === null) {
				byId('hex-meta').textContent = ''
				byId('hex-content').textContent = error.message || 'Unable to load file'
				byId('hex-content').classList.add('hex-content--message')
			}
		} finally {
			busy = false
		}
	}

	const saveChanges = async () => {
		if (!editable || !dirty || busy) return
		busy = true
		byId('hex-save').disabled = byId('hex-undo').disabled = true
		setStatus('Saving…')
		try {
			await save()
			setStatus('Saved')
		} catch (error) {
			setDirty(true)
			setStatus(error.message || 'Unable to save file')
		} finally {
			busy = false
		}
	}

	const showText = (data) => {
		const text = (data.mode === 'md' ? data.markdown : data.text) || ''
		const crlf = (text.match(/\r\n/g) || []).length
		const breaks = (text.match(/\r\n|\r|\n/g) || []).length
		const lineEnding = crlf > 0 && crlf === breaks ? '\r\n' : '\n'
		const mixed = text.includes('\r') && lineEnding === '\n'

		const editor = document.createElement('textarea')
		editor.id = 'hex-editor'
		editor.className = 'hex-editor'
		editor.spellcheck = false
		editor.wrap = 'off'
		editor.value = text
		editor.readOnly = !editable
		// The textarea normalizes line endings, so compare against its own value.
		originalText = editor.value
		editor.addEventListener('input', () => setDirty(editor.value !== originalText))
		byId('hex-content').replaceChildren(editor)
		byId('hex-edit-tools').hidden = !editable
		revert = () => {
			editor.value = originalText
			setDirty(false)
			setStatus('Changes reverted')
		}
		save = async () => {
			const value = editor.value
			const result = await request(root.dataset.apiUrl, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
				body: new URLSearchParams({ content: value.replaceAll('\n', lineEnding), etag }),
			})
			etag = result.etag
			originalText = value
			// Text typed while the request was running is still unsaved.
			setDirty(editor.value !== originalText)
		}
		byId('hex-inspector').textContent = `${data.encoding} · ${mixed ? 'Mixed line endings' : lineEnding === '\n' ? 'LF' : 'CRLF'}`
		if (!editable) {
			byId('hex-inspector').textContent = ''
			setStatus(data.notice || 'Read-only')
		} else {
			setStatus(mixed ? 'Editable. Saving converts mixed line endings to LF' : 'Editable')
		}
	}

	const showHex = (first) => {
		const { signal } = view
		const content = byId('hex-content')
		const size = Number(first.size)
		let bytes = new Uint8Array(0)
		let base = 0
		let anchor = 0
		let cursor = 0
		let dragging = false
		let pane = 'hex'
		let highNibble = null
		let edits = new Map() // position in block -> original byte
		let history = []

		const element = (tag, className, text) => {
			const node = document.createElement(tag)
			node.className = className
			if (text !== undefined) node.textContent = text
			return node
		}
		const range = () => [Math.min(anchor, cursor), Math.max(anchor, cursor)]
		const kind = (byte) => byte === 0 ? 'zero' : byte >= 32 && byte <= 126 ? 'text' : byte > 126 ? 'high' : 'control'
		const idle = () => editable ? 'Click a byte and type to overwrite it' : first.notice || 'Read-only'

		byId('hex-hex-tools').hidden = false
		byId('hex-edit-tools').hidden = !editable
		if (size === 0) {
			byId('hex-hex-tools').hidden = true
			byId('hex-edit-tools').hidden = true
			content.textContent = 'Empty file. Switch to Text to add content.'
			content.classList.add('hex-content--message')
			return
		}

		const head = element('div', 'hex-row hex-row--head')
		head.append(element('span', 'hex-offset', 'Offset'))
		for (let i = 0; i < ROW; i++) head.append(element('span', 'hex-byte', hex(i, 2)))
		head.append(element('span', 'hex-ascii', 'Decoded text'))
		const rows = element('div', 'hex-rows')
		content.classList.add('hex-content--grid')
		content.tabIndex = 0
		content.setAttribute('aria-label', 'Hex view. Use the arrow keys to move between bytes.')
		content.replaceChildren(head, rows)

		// Only the visible rows are in the page, so large files stay fast.
		const render = () => {
			const total = Math.ceil(bytes.length / ROW)
			const from = Math.max(0, Math.floor(content.scrollTop / ROW_HEIGHT) - 5)
			const to = Math.min(total, from + Math.ceil(content.clientHeight / ROW_HEIGHT) + 10)
			const [start, end] = range()
			const list = []
			for (let r = from; r < to; r++) {
				const row = element('div', 'hex-row')
				row.style.top = `${r * ROW_HEIGHT}px`
				row.append(element('span', 'hex-offset', hex(base + r * ROW, 8)))
				const ascii = element('span', 'hex-ascii')
				for (let i = 0; i < ROW; i++) {
					const at = r * ROW + i
					if (at >= bytes.length) {
						row.append(element('span', 'hex-byte', ''))
						continue
					}
					const byte = bytes[at]
					const state = ` hex-${kind(byte)}${edits.has(at) ? ' hex-changed' : ''}${at >= start && at <= end ? ' hex-selected' : ''}`
					const caret = (name) => at === cursor && pane === name ? ' hex-caret' : ''
					const cell = element('span', 'hex-byte' + state + caret('hex'), hex(byte, 2))
					const char = element('span', 'hex-char' + state + caret('text'), kind(byte) === 'text' ? String.fromCharCode(byte) : '·')
					cell.dataset.at = char.dataset.at = at
					char.dataset.pane = 'text'
					row.append(cell)
					ascii.append(char)
				}
				row.append(ascii)
				list.push(row)
			}
			rows.replaceChildren(...list)
		}

		const inspect = () => {
			const [from, to] = range()
			const byte = bytes[from]
			const parts = [`Offset 0x${hex(base + from, 8)} (${base + from})`]
			if (to > from) {
				parts.push(`${to - from + 1} bytes selected`)
			} else {
				const view = new DataView(bytes.buffer, from)
				parts.push(`Dec ${byte}`, `Bin ${byte.toString(2).padStart(8, '0')}`)
				if (view.byteLength >= 2) parts.push(`U16 LE ${view.getUint16(0, true)}`)
				if (view.byteLength >= 4) parts.push(`U32 LE ${view.getUint32(0, true)}`)
			}
			if (edits.size > 0) parts.push(`${edits.size} changed`)
			byId('hex-inspector').textContent = parts.join(' · ')
		}

		const select = (start, end = start) => {
			const clamp = (value) => Math.max(0, Math.min(bytes.length - 1, value))
			anchor = clamp(start)
			cursor = clamp(end)
			highNibble = null
			const top = Math.floor(cursor / ROW) * ROW_HEIGHT
			const visible = content.clientHeight - ROW_HEIGHT * 2
			if (top < content.scrollTop) content.scrollTop = top
			else if (top > content.scrollTop + visible) content.scrollTop = top - visible
			render()
			inspect()
		}

		const show = (data) => {
			bytes = Uint8Array.from(atob(data.data), (char) => char.charCodeAt(0))
			base = data.offset
			etag = data.etag
			edits = new Map()
			history = []
			setDirty(false)
			rows.style.height = `${Math.ceil(bytes.length / ROW) * ROW_HEIGHT}px`
			byId('hex-prev').hidden = byId('hex-next').hidden = size <= data.blockSize
			byId('hex-prev').disabled = base === 0
			byId('hex-next').disabled = base + bytes.length >= size
			select(0)
			setStatus(idle())
		}

		const load = async (offset) => {
			if (busy || !confirmDiscard()) return false
			busy = true
			setStatus('Loading…')
			try {
				show(await request(`${root.dataset.apiUrl}?mode=hex&offset=${offset}`))
				return true
			} catch (error) {
				setStatus(error.message)
				return false
			} finally {
				busy = false
			}
		}

		const put = (at, byte) => {
			const original = edits.has(at) ? edits.get(at) : bytes[at]
			bytes[at] = byte
			if (byte === original) edits.delete(at)
			else edits.set(at, original)
			setDirty(edits.size > 0)
		}
		// One history entry per typed byte or paste.
		const write = (at, values) => {
			const old = Array.from(bytes.subarray(at, at + values.length))
			history.push([at, old])
			old.forEach((_, i) => put(at + i, values[i]))
			return old.length
		}

		revert = () => {
			edits.forEach((byte, at) => { bytes[at] = byte })
			edits = new Map()
			history = []
			setDirty(false)
			select(cursor)
			setStatus('Changes reverted')
		}

		save = async () => {
			const list = []
			for (const at of [...edits.keys()].sort((a, b) => a - b)) {
				const last = list[list.length - 1]
				if (last && last.at + last.values.length === at) last.values.push(bytes[at])
				else list.push({ at, values: [bytes[at]] })
			}
			const result = await request(root.dataset.bytesUrl, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					etag,
					edits: list.map(({ at, values }) => ({ offset: base + at, hex: values.map((byte) => hex(byte, 2)).join('') })),
				}),
			})
			etag = result.etag
			edits = new Map()
			history = []
			setDirty(false)
			select(cursor)
		}

		const positionOf = (event) => {
			const at = event.target.dataset?.at
			return at === undefined ? null : Number(at)
		}
		rows.addEventListener('mousedown', (event) => {
			const at = positionOf(event)
			if (at === null || event.button !== 0) return
			event.preventDefault()
			content.focus({ preventScroll: true })
			pane = event.target.dataset.pane || 'hex'
			dragging = true
			select(event.shiftKey ? anchor : at, at)
		})
		rows.addEventListener('mouseover', (event) => {
			const at = positionOf(event)
			if (dragging && at !== null && at !== cursor) select(anchor, at)
		})
		window.addEventListener('mouseup', () => { dragging = false }, { signal })
		content.addEventListener('scroll', render)
		window.addEventListener('resize', render, { signal })

		content.addEventListener('keydown', (event) => {
			if (event.altKey || busy) return
			if (event.ctrlKey || event.metaKey) {
				if (event.key.toLowerCase() === 'z' && history.length > 0) {
					event.preventDefault()
					const [at, old] = history.pop()
					old.forEach((byte, i) => put(at + i, byte))
					select(at)
				} else if (event.key.toLowerCase() === 'a') {
					event.preventDefault()
					anchor = 0
					cursor = bytes.length - 1
					render()
					inspect()
				}
				return
			}

			if (editable && pane === 'hex' && /^[0-9a-f]$/i.test(event.key)) {
				event.preventDefault()
				const digit = parseInt(event.key, 16)
				const at = cursor
				if (highNibble === null) {
					write(at, [(digit << 4) | (bytes[at] & 15)])
					select(at)
					highNibble = digit
				} else {
					// Same history entry as the first digit.
					put(at, (highNibble << 4) | digit)
					select(at + 1)
				}
				return
			}
			if (editable && pane === 'text' && /^[\x20-\x7e]$/.test(event.key)) {
				event.preventDefault()
				write(cursor, [event.key.charCodeAt(0)])
				select(cursor + 1)
				return
			}

			const page = Math.max(1, Math.floor(content.clientHeight / ROW_HEIGHT) - 2) * ROW
			const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -ROW, ArrowDown: ROW, PageUp: -page, PageDown: page }
			let next
			if (event.key in steps) next = cursor + steps[event.key]
			else if (event.key === 'Home') next = 0
			else if (event.key === 'End') next = bytes.length - 1
			else return
			event.preventDefault()
			next = Math.max(0, Math.min(bytes.length - 1, next))
			select(event.shiftKey ? anchor : next, next)
		})
		document.addEventListener('copy', (event) => {
			if (document.activeElement !== content) return
			const selected = Array.from(bytes.subarray(range()[0], range()[1] + 1))
			event.clipboardData.setData('text/plain', pane === 'text'
				? selected.map((byte) => kind(byte) === 'text' ? String.fromCharCode(byte) : '.').join('')
				: selected.map((byte) => hex(byte, 2)).join(' '))
			event.preventDefault()
			setStatus(`Copied ${selected.length} bytes`)
		}, { signal })
		document.addEventListener('paste', (event) => {
			if (document.activeElement !== content || !editable || busy) return
			event.preventDefault()
			const text = event.clipboardData.getData('text/plain')
			const digits = text.replace(/\s+/g, '')
			if (pane === 'hex' && !/^([0-9a-f]{2})+$/i.test(digits)) {
				setStatus('Paste hex pairs such as 4D 5A, or click the decoded text column to paste text')
				return
			}
			const values = pane === 'hex' ? digits.match(/../g).map((pair) => parseInt(pair, 16)) : [...new TextEncoder().encode(text)]
			if (values.length === 0) return
			const at = range()[0]
			const written = write(at, values)
			select(at + written)
			setStatus(written < values.length ? `Overwrote ${written} bytes; the rest did not fit` : `Overwrote ${written} bytes`)
		}, { signal })

		byId('hex-prev').addEventListener('click', () => load(base - first.blockSize), { signal })
		byId('hex-next').addEventListener('click', () => load(base + first.blockSize), { signal })
		byId('hex-goto-form').addEventListener('submit', async (event) => {
			event.preventDefault()
			const value = byId('hex-goto').value.trim().replace(/^0x/i, '')
			const at = /^[0-9a-f]+$/i.test(value) ? parseInt(value, 16) : NaN
			if (!(at < size)) {
				setStatus(`Enter a hex offset from 0 to ${hex(size - 1, 1)}`)
				return
			}
			const block = Math.floor(at / first.blockSize) * first.blockSize
			if (block !== base && !await load(block)) return
			select(at - base)
			setStatus(idle())
			content.focus({ preventScroll: true })
		}, { signal })
		byId('hex-find-form').addEventListener('submit', (event) => {
			event.preventDefault()
			const query = byId('hex-find').value
			if (query === '') return
			// Space-separated byte pairs are hex; anything else is text.
			const isHex = /^\s*[0-9a-f]{2}(\s+[0-9a-f]{2})*\s*$/i.test(query)
			const needle = isHex
				? query.trim().split(/\s+/).map((pair) => parseInt(pair, 16))
				: [...new TextEncoder().encode(query)]
			const count = bytes.length - needle.length + 1
			const start = range()[0] + 1
			const what = isHex ? 'Bytes' : 'Text'
			for (let i = 0; i < count; i++) {
				const at = (start + i) % count
				if (needle.every((byte, n) => bytes[at + n] === byte)) {
					select(at + needle.length - 1, at)
					setStatus(`${what} found at 0x${hex(base + at, 1)}. Press Enter for the next match`)
					return
				}
			}
			setStatus(`${what} not found${size > first.blockSize ? ' in this 1 MB block' : ''}`)
		}, { signal })

		show(first)
	}

	const boot = () => {
		root = byId('hex-viewer')
		if (!root) return
		document.body.appendChild(root)
		byId('hex-back').addEventListener('click', leave)
		byId('hex-close').addEventListener('click', leave)
		byId('hex-mode-text').addEventListener('click', () => openMode('text'))
		byId('hex-mode-hex').addEventListener('click', () => openMode('hex'))
		byId('hex-save').addEventListener('click', saveChanges)
		byId('hex-undo').addEventListener('click', () => { if (!busy) revert() })
		document.addEventListener('keydown', (event) => {
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
				event.preventDefault()
				void saveChanges()
			}
		})
		window.addEventListener('beforeunload', (event) => {
			if (dirty) event.preventDefault()
		})

		void openMode(root.dataset.mode || 'auto')
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', boot, { once: true })
	} else {
		boot()
	}
})()
