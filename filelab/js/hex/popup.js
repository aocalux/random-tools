'use strict';

// The auxiliary window owns the real editor panel, not a second application.
// Moving the existing DOM preserves event handlers, controls and BinaryDocument
// identity, including pending nibble input, selection, undo and redo.

function copyPopupStyles(doc) {
    // A compact base fallback remains if local-file CSS access is blocked.
    const fallback = doc.createElement('style');
    fallback.textContent = 'html{color-scheme:dark;--border:#38323e;--muted:#ada3b1;--pink:#e04ea1}body{margin:0;padding:16px;background:#141216;color:#f2eff4;font:14px/1.5 system-ui,sans-serif}button,input,select{font:inherit;color:inherit;background:#25212a;border:1px solid #38323e;padding:7px;border-radius:6px}button{cursor:pointer}[hidden]{display:none!important}.actions,.editor-toolbar,.editor-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.editor-head{justify-content:space-between}.panel{background:#1d1a20;border:1px solid #38323e;padding:14px;border-radius:10px}.editor-frame{display:grid;grid-template-columns:minmax(0,1fr) 220px;gap:12px}.editor-viewport{overflow:auto;max-height:62vh;border:1px solid #38323e}.editor-grid{font:13px/1.6 monospace;white-space:nowrap}.editor-grid td{padding:2px 6px}.ascii-byte{display:inline-block;width:1ch}.caret{background:#6c4263!important;color:white}.range-selected{background:#493249}.editor-dialog{position:fixed;inset:0;display:grid;place-items:center;background:#0009}.editor-dialog article{background:#1d1a20;border:1px solid #38323e;padding:20px;width:min(90%,520px)}.editor-dialog textarea{display:block;width:100%;min-height:100px}.toast{position:fixed;bottom:20px;right:20px;background:#302437;padding:12px;z-index:5}.hex-popup-heading{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}';
    fallback.textContent += '/* Desktop-style auxiliary window: only the data panes scroll. */\n.hex-popup-root { height: 100%; overflow: hidden; }\n.hex-popup-body {\n    margin: 0; padding: 0; height: 100%; height: 100dvh;\n    min-height: 0; display: flex; flex-direction: column; overflow: hidden;\n}\n.hex-popup-heading {\n    display: flex; flex: 0 0 auto; align-items: center; gap: 12px;\n    padding: 5px 12px; min-height: 38px; margin: 0;\n    border-bottom: 1px solid var(--border);\n}\n.hex-popup-heading strong { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }\n.hex-popup-heading .local { white-space: nowrap; }\n.hex-popup-heading select { padding: 3px 7px; }\n.hex-popup-body #hexEditorPanel {\n    flex: 1; min-height: 0; min-width: 0; width: 100%; margin: 0; padding: 0;\n    border: 0; border-radius: 0; display: flex; flex-direction: column; overflow: hidden; gap: 0;\n}\n.hex-popup-body .editor-head, .hex-popup-body .editor-toolbar {\n    flex: 0 0 auto; flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden;\n    white-space: nowrap; margin: 0; padding: 6px 10px; border-bottom: 1px solid var(--border);\n}\n.hex-popup-body .editor-head > *, .hex-popup-body .editor-toolbar > * { flex-shrink: 0; }\n.hex-popup-body .editor-head .actions { flex-wrap: nowrap; }\n.hex-popup-body .editor-toolbar .wide-input { flex: 1 0 140px; min-width: 140px; }\n.hex-popup-body #searchStatus { flex: 0 0 auto; padding: 2px 10px; }\n.hex-popup-body #searchStatus:empty { display: none; }\n.hex-popup-body .editor-frame {\n    flex: 1; min-height: 0; min-width: 0; margin: 0; display: grid;\n    grid-template-columns: minmax(0, 1fr) clamp(150px, 22vw, 240px);\n    grid-template-rows: minmax(0, 1fr) auto; gap: 0; overflow: hidden; align-items: stretch;\n}\n.hex-popup-body .editor-frame > div:first-child { display: contents; }\n.hex-popup-body .editor-viewport {\n    grid-area: 1 / 1; min-height: 0; min-width: 0; max-height: none;\n    height: 100%; border: 0; border-radius: 0; overflow: auto;\n}\n.hex-popup-body .editor-aside {\n    grid-area: 1 / 2; min-width: 0; min-height: 0; overflow: auto;\n    border-radius: 0; border-width: 0 0 0 1px;\n}\n.hex-popup-body .editor-status {\n    grid-area: 2 / 1 / 3 / 3; margin: 0; border: 0; border-top: 1px solid var(--border);\n    border-radius: 0; flex-wrap: nowrap; overflow-x: auto; white-space: nowrap;\n}\n.hex-popup-body .editor-help { display: none; }\n@media (max-width: 550px) {\n    .hex-popup-heading .local { display: none; }\n    .hex-popup-body .editor-frame { grid-template-columns: minmax(0, 1fr) 125px; }\n    .hex-popup-body .editor-aside { padding: 6px; }\n    .hex-popup-body .editor-aside .meta { grid-template-columns: 1fr; gap: 2px; }\n}\n';
    doc.head.append(fallback);

    // Inline source styles are copied directly. For split source, prefer the
    // CSSOM when readable, otherwise retain an absolute stylesheet URL.
    for (const style of document.querySelectorAll('head style, head link[rel="stylesheet"]')) {
        if (style.tagName === 'STYLE') {
            doc.head.append(style.cloneNode(true));
            continue;
        }
        try {
            const rules = Array.from(style.sheet.cssRules, rule => rule.cssText);
            const inline = doc.createElement('style');
            inline.textContent = rules.join('\n');
            doc.head.append(inline);
        } catch {
            const link = doc.createElement('link');
            link.rel = 'stylesheet';
            link.href = style.href;
            doc.head.append(link);
        }
    }
}

function focusHexPopup() {
    if (!isHexDetached()) return;
    try {
        hexPopupState.win.focus();
        $('hexViewport').focus({preventScroll: true});
    } catch {}
}

function refreshHexPopup() {
    if (!isHexDetached() || !state.editor) return;
    const filename = state.file?.name || tr('Unbenannt');
    hexPopupState.doc.title = filename + ' — Hex Editor · File Lab';
    hexPopupState.filename.textContent = filename;
    renderHex();
}

function closeHexPopup(showEditor = true, closeWindow = true) {
    const session = hexPopupState;
    if (!session) return;
    // Clear first so pagehide/beforeunload cannot re-enter this operation.
    hexPopupState = null;
    clearInterval(session.watch);
    mouseSelecting = false;

    // The node references remain valid even if the popup closed unexpectedly.
    session.home.insertBefore(session.panel, session.next?.parentNode === session.home ? session.next : null);
    if (session.dialog.ownerDocument !== document) {
        document.body.append(session.dialog);
    }
    $('hexDetachedPlaceholder').hidden = true;
    $('popoutHex').textContent = tr('In Fenster öffnen ↗');
    $('popoutHex').title = tr('Hex Editor in einem eigenen Fenster öffnen');

    if (closeWindow) {
        try {
            if (!session.win.closed) session.win.close();
        } catch {}
    }
    if (showEditor && state.file) {
        switchTab('hex');
        try { window.focus(); } catch {}
    } else if (state.tab === 'hex' && state.editor) {
        renderHex();
    }
}

function openHexPopup() {
    if (!state.editor) return;
    if (isHexDetached()) {
        focusHexPopup();
        return;
    }
    if (hexPopupState) closeHexPopup(false, false);

    let popup;
    let session;
    try {
        // Direct user click is required by Safari and other popup blockers.
        popup = window.open('', '_blank', 'popup=yes,width=1300,height=850,resizable=yes,scrollbars=no');
        if (!popup || popup.closed) throw new Error(tr('Das Browserfenster wurde blockiert.'));
        const doc = popup.document;
        if (!doc?.head || !doc?.body) throw new Error(tr('Auf das neue Fenster kann nicht zugegriffen werden.'));
        const panel = $('hexEditorPanel');
        const dialog = $('editorDialog');

        session = {
            win: popup, doc, panel, dialog,
            home: panel.parentNode,
            next: panel.nextSibling,
            watch: null
        };

        // This document contains no remotely loaded code; all operations still
        // run in the opener against the single in-memory file.
        doc.documentElement.lang = uiLanguage;
        doc.documentElement.className = 'hex-popup-root';
        doc.head.replaceChildren();
        const charset = doc.createElement('meta');
        charset.setAttribute('charset', 'utf-8');
        const viewport = doc.createElement('meta');
        viewport.name = 'viewport';
        viewport.content = 'width=device-width, initial-scale=1';
        doc.head.append(charset, viewport);
        copyPopupStyles(doc);

        doc.body.replaceChildren();
        doc.body.className = 'hex-popup-body';
        const header = doc.createElement('header');
        header.className = 'hex-popup-heading';
        const filename = doc.createElement('strong');
        filename.textContent = state.file?.name || tr('Unbenannt');
        const local = doc.createElement('span');
        local.className = 'local';
        local.textContent = tr('File Lab · Lokal');
        header.append(filename, local, createLanguageSelector(doc, 'popupLanguageSelect'));
        session.local = local;
        const toast = doc.createElement('div');
        toast.id = 'hexPopupToast';
        toast.className = 'toast';
        toast.setAttribute('role', 'status');
        toast.hidden = true;
        doc.body.append(header, toast);
        session.filename = filename;
        hexPopupState = session;

        // append adopts the existing node into the popup document.
        doc.body.insertBefore(panel, toast);
        $('hexDetachedPlaceholder').hidden = false;
        $('popoutHex').textContent = tr('↙ Ins Hauptfenster');
        $('popoutHex').title = tr('Hex Editor ins Hauptfenster zurückholen');

        doc.addEventListener('pointerup', () => mouseSelecting = false);
        doc.addEventListener('pointercancel', () => mouseSelecting = false);
        doc.addEventListener('dragover', e => {
            if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
        });
        doc.addEventListener('drop', e => {
            if (e.dataTransfer?.files.length) {
                e.preventDefault();
                requestOpenFile(e.dataTransfer.files[0]);
            }
        });

        const onClosed = () => {
            if (hexPopupState === session) closeHexPopup(false, false);
        };
        popup.addEventListener('pagehide', onClosed);
        popup.addEventListener('beforeunload', onClosed);
        // Fallback for browsers that do not deliver pagehide when a popup closes.
        session.watch = setInterval(() => {
            if (hexPopupState !== session) return;
            if (popup.closed) onClosed();
        }, 400);

        refreshHexPopup();
        focusHexPopup();
    } catch (error) {
        if (hexPopupState === session) closeHexPopup(false);
        else if (popup) {
            try { popup.close(); } catch {}
        }
        notify(tr('Fenster konnte nicht geöffnet werden. Bitte Popups für diese Seite erlauben. ') + (error.message || ''));
    }
}

function initHexPopup() {
    $('popoutHex').onclick = () => {
        if (isHexDetached()) closeHexPopup(true);
        else openHexPopup();
    };
    $('focusHexPopup').onclick = focusHexPopup;
    $('returnHexPopup').onclick = () => closeHexPopup(true);
    window.addEventListener('pagehide', () => closeHexPopup(false));
}
