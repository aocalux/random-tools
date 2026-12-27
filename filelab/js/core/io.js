'use strict';

// Local file reading, downloading and streamed output.

async function readBlobBytes(blob) {
    const reader = () => new Promise((resolve, reject) => {
        if (typeof FileReader !== 'function') {
            reject(Error(tr('FileReader nicht verfügbar')));
            return
        }
        const r = new FileReader();
        r.onload = () => resolve(new Uint8Array(r.result));
        r.onerror = () => reject(r.error || Error(tr('Datei konnte nicht gelesen werden')));
        r.onabort = () => reject(Error(tr('Lesen abgebrochen')));
        r.readAsArrayBuffer(blob)
    });
    if (typeof location !== 'undefined' && location.protocol === 'file:' && typeof FileReader === 'function') {
        try {
            return await reader()
        } catch (first) {
            if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
            throw first
        }
    }
    try {
        if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
        return await reader()
    } catch (first) {
        if (typeof FileReader === 'function') return await reader();
        throw first
    }
}

const read = (file, start, end) => typeof file.readRange === 'function' ? file.readRange(start, end): readBlobBytes(start === 0 && end >= file.size ? file: file.slice(start, end));

function download(name, content, type) {
    saveBlob(new Blob([content], {type}), name)
}

function saveBlob(blob, name, host = activeUiDocument()) {
    // Use the opener when the requested auxiliary window was closed meanwhile.
    if (host !== document && (!hexPopupState || hexPopupState.doc !== host || !isHexDetached())) host = document;
    const urlApi = host.defaultView?.URL || URL;
    const url = urlApi.createObjectURL(blob),
    a = host.createElement('a');
    a.href = url;
    a.download = name;
    host.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => urlApi.revokeObjectURL(url), 60000)
}

async function outputChunks(generator, name, type, alive, writerHandle = null) {
    let writer = null,
    parts = [];
    try {
        if (writerHandle) writer = await writerHandle.createWritable();
        for await (const part of generator) {
            if (!alive()) throw Error(tr('Abgebrochen'));
            if (writer) await writer.write(part);
            else parts.push(part)
        }
        if (!alive()) throw Error(tr('Abgebrochen'));
        if (writer) await writer.close();
        else saveBlob(new Blob(parts, {type}), name);
        return true
    } catch (e) {
        if (writer) await writer.abort().catch (() => {});
        throw e
    }
}

async function chooseOutput(name, host = activeUiDocument()) {
    const context = host.defaultView || (typeof window !== 'undefined' ? window : null);
    if (typeof context?.showSaveFilePicker === 'function') {
        try {
            return await context.showSaveFilePicker({suggestedName: name})
        } catch (e) {
            if (e.name === 'AbortError') throw Error(tr('Abgebrochen'));
            if (e.name !== 'SecurityError' && e.name !== 'NotAllowedError') throw e
        }
    }
    return null
}
