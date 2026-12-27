'use strict';

// Full-file streaming and hash calculation with read fallbacks.

// Read strategy is selected per file. A failed strategy restarts the entire
// hash computation so no bytes can be silently skipped or counted twice.
async function * byteChunks(file, mode, alive) {
    const step = 256 * 1024;
    if (mode === 'direct') {
        const data = await readBlobBytes(file);
        if (data.length !== file.size) throw Error(tr('Datei unvollständig gelesen (') + data.length + ' / ' + file.size + ' Bytes)');
        for (let p = 0; p < data.length && alive(); p += step) yield data.subarray(p, p + step);
        return
    }
    if (mode === 'stream') {
        const reader = file.stream().getReader();
        let completed = false;
        try {
            for (;;) {
                if (!alive()) return;
                const item = await reader.read();
                if (item.done) {
                    completed = true;
                    return
                }
                const data = item.value;
                if (!(data instanceof Uint8Array)) throw Error(tr('Ungültiger Datenblock'));
                for (let p = 0; p < data.length && alive(); p += step) yield data.subarray(p, p + step)
            }
        } finally {
            if (!completed) await reader.cancel().catch (() => {});
            try {
                reader.releaseLock()
            } catch {}
        }
    }
    else {
        for (let pos = 0; pos < file.size && alive();) {
            const end = Math.min(pos + step, file.size),
            data = mode === 'virtual' ? await file.readRange(pos, end): await readBlobBytes(file.slice(pos, end));
            if (!alive()) return;
            if (data.length !== end - pos) throw Error(tr('Unvollständiger Datenblock bei Byte ') + pos + ' (' + data.length + ' / ' + (end - pos) + ')');
            yield data;
            pos = end
        }
    }
}

async function scanFile(file, names, emit, alive = () => true) {
    const modes = typeof file.readRange === 'function' ? ['virtual']: file.size === 0 ? ['slices']: file.size <= 16 * 1024 * 1024 ? ['direct', ...(typeof file.stream === 'function' ? ['stream']: []), 'slices']: [...(typeof file.stream === 'function' ? ['stream']: []), 'slices'];
    const failure = [];
    for (const mode of modes) {
        if (!alive()) return;
        const algs = names.map(n => [n, makeHasher(n)]),
        counts = new Float64Array(256);
        let print = 0,
        position = 0,
        last = 0,
        lastYield = 0;
        emit({
            kind: 'start',
            mode,
            position: 0,
            counts: Array.from(counts),
            print
        });
        try {
            for await (const a of byteChunks(file, mode, alive)) {
                if (!alive()) return;
                if (!a.length) continue;
                if (position + a.length > file.size) throw Error(tr('Mehr Daten als erwartet gelesen'));
                for (let i = 0; i < a.length; i++) {
                    const b = a[i];
                    counts[b]++;
                    if (b >= 32 && b <= 126) print++
                }
                for (const [, hasher] of algs) hasher.update(a);
                position += a.length;
                const now = Date.now();
                if (now - last >= 180) {
                    last = now;
                    emit({
                        kind: 'progress',
                        mode,
                        position,
                        counts: Array.from(counts),
                        print
                    })
                }
                if (now - lastYield >= 35) {
                    lastYield = now;
                    await new Promise(r => setTimeout(r, 0))
                }
            }
            if (!alive()) return;
            if (position !== file.size) throw Error(tr('Datei unvollständig gelesen (') + position + ' / ' + file.size + ' Bytes)');
            const hashes = {};
            for (const [n, h] of algs) hashes[n] = h.digest('hex');
            emit({
                kind: 'done',
                mode,
                position,
                counts: Array.from(counts),
                print,
                hashes
            });
            return;
        } catch (e) {
            if (!alive()) return;
            failure.push(mode + ': ' + (e.message || String(e)));
            emit({
                kind: 'retry',
                mode,
                position,
                counts: Array.from(counts),
                print,
                message: failure[failure.length - 1]
            });
        }
    }
    throw Error(failure.join(' · ') || tr('Kein Leseverfahren verfügbar'));
}
