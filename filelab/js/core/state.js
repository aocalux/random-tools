'use strict';

// Shared application state and byte/offset helpers.

// All processing happens on the selected local File object.
// The editor can move to a same-origin auxiliary window. DOM lookups
// continue to use the original element instances and the shared state.
let hexPopupState = null;
const $ = id => document.getElementById(id) || hexPopupState?.doc?.getElementById(id) || null;

function isHexDetached() {
    return !!hexPopupState && !hexPopupState.win.closed;
}

function isHexEditorVisible() {
    return state.tab === 'hex' || isHexDetached();
}

function activeUiDocument() {
    if (isHexDetached()) {
        try {
            if (hexPopupState.doc.hasFocus()) return hexPopupState.doc;
        } catch {}
    }
    return document;
}


const TEXT_PAGE = 128 * 1024, SCAN_CHUNK = 1024 * 1024, STRING_PAGE = 100;

const state = {
    file: null,
    version: 0,
    page: 0,
    tab: 'overview',
    hashes: {},
    hashIdentity: null,
    hashActive: null,
    hashRunning: false,
    hashMeta: null,
    match: null,
    strings: [],
    imageUrl: null,
    searchRun: 0,
    hexRun: 0,
    hashRun: 0,
    stringRun: 0,
    textRun: 0,
    textOffset: 0,
    patches: new Map(),
    stringPages: [],
    stringPage: 0,
    compare: null,
    compareRun: 0,
    convertRun: 0,
    stringExportRun: 0,
    editor: null,
    editorCursor: 0,
    editorAnchor: 0,
    editorHasSelection: false,
    editorColumn: "hex",
    editorMode: "overwrite",
    editorNibble: ""
};

const hex = (n, l = 2) => n.toString(16).toUpperCase().padStart(l, '0');

const bytesHex = arr => Array.from(arr, b => hex(b)).join(' ');

const size = n => {
    if (n < 1024) return n + ' B';
    const u = ['KiB', 'MiB', 'GiB', 'TiB'];
    let i = - 1;
    do {
        n /= 1024;
        i++
    }
    while (n >= 1024 && i < u.length - 1);
    return n.toLocaleString(uiLocale(), {maximumFractionDigits: 2}) + ' ' + u[i]
};

const ascii = b => b >= 32 && b <= 126 ? String.fromCharCode(b): '.';

function prefix(a, offset, p) {
    return p.every((v, i) => a[offset + i] === v)
}

function str(a, o, s) {
    return prefix(a, o, Array.from(s, c => c.charCodeAt(0)))
}

const extension = f => f.name.includes('.') ? f.name.split('.').pop().toLowerCase(): '';

function offsetWidth() {
    return Math.max(8, hex(Math.max(0,(state.editor?.size ?? state.file?.size ?? 0)), 1).length)
}

function pageLength() {
    return Number($('pageSize').value)
}

function parseOffset(s) {
    s = String(s).trim();
    if (/^0x[\da-f]+$/i.test(s)) return parseInt(s.slice(2), 16);
    if (/^\d+$/.test(s)) return Number(s);
    return NaN
}

function parseBytes(s) {
    const clean = s.replace(/(?:0x)|[\s,]/gi, '');
    return /^(?:[\da-f]{2})+$/i.test(clean) ? Uint8Array.from(clean.match(/../g), b => parseInt(b, 16)): null
}
