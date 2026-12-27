'use strict';

// Piece-table binary document model and undo/redo history.

// A piece table. Only inserted/replaced bytes are retained in memory;
// original file spans remain references to the original File.
class RepeatSource {
    constructor(pattern, length) {
        this.pattern = pattern.slice();
        this.length = this.size = length
    }
    async readRange(start, end) {
        const length = end - start,
        out = new Uint8Array(length);
        if (!length) return out;
        for (let i = 0; i < Math.min(this.pattern.length, length); i++) out[i] = this.pattern[(start + i) % this.pattern.length];
        let offset = Math.min(this.pattern.length, length);
        while (offset < length) {
            const n = Math.min(offset, length - offset);
            out.copyWithin(offset, 0, n);
            offset += n
        }
        return out
    }
    slice(start, end) {
        const length = end - start;
        if (!length) return new Blob([]);
        const pattern = this.pattern,
        rotation = start % pattern.length;
        const unit = new Uint8Array(pattern.length);
        unit.set(pattern.subarray(rotation));
        unit.set(pattern.subarray(0, rotation), pattern.length - rotation);
        let remaining = Math.floor(length / unit.length),
        block = new Blob([unit]),
        parts = [];
        while (remaining) {
            if (remaining % 2) parts.push(block);
            remaining = Math.floor(remaining / 2);
            if (remaining) block = new Blob([block, block])
        }
        const tail = length % unit.length;
        if (tail) parts.push(unit.subarray(0, tail));
        return new Blob(parts)
    }
}

class BinaryDocument {
    constructor(file) {
        this.file = file;
        this.pieces = file.size ? [{
            source: file,
            start: 0,
            length: file.size,
            edited: false
        }]: [];
        this.size = file.size;
        this.undoStack = [];
        this.redoStack = [];
        this.revision = 0;
        this.nextRevision = 0;
        this.savedRevision = 0;
        this.buffer = null;
        this.bufferUsed = 0;
        this.index()
    }
    index() {
        this.ends = [];
        let end = 0;
        for (const p of this.pieces) {
            end += p.length;
            this.ends.push(end)
        }
        this.size = end
    }
    locate(offset) {
        let lo = 0,
        hi = this.ends.length;
        while (lo < hi) {
            const m = (lo + hi) >> 1;
            if (this.ends[m] <= offset) lo = m + 1;
            else hi = m
        }
        return lo
    }
    spans(start, end) {
        const out = [];
        if (end <= start) return out;
        for (let i = this.locate(start); i < this.pieces.length; i++) {
            const p = this.pieces[i],
            base = i ? this.ends[i - 1]: 0;
            if (base >= end) break;
            const l = Math.max(0, start - base),
            r = Math.min(p.length, end - base);
            if (r > l) out.push({
                source: p.source,
                start: p.start + l,
                length: r - l,
                edited: p.edited
            })
        }
        return out
    }
    appendBytes(bytes) {
        if (!bytes.length) return [];
        if (bytes instanceof RepeatSource) return [{
            source: bytes,
            start: 0,
            length: bytes.length,
            edited: true
        }];
        let source,
        start = 0;
        if (bytes.length >= 65536) {
            source = bytes.slice()
        } else {
            if (!this.buffer || this.bufferUsed + bytes.length > this.buffer.length) {
                this.buffer = new Uint8Array(65536);
                this.bufferUsed = 0
            }
            source = this.buffer;
            start = this.bufferUsed;
            source.set(bytes, start);
            this.bufferUsed += bytes.length
        }
        return [{
            source,
            start,
            length: bytes.length,
            edited: true
        }]
    }
    splice(start, remove, insert) {
        const pieces = [...this.spans(0, start), ...insert, ...this.spans(start + remove, this.size)],
        merged = [];
        for (const p of pieces) {
            const prev = merged[merged.length - 1];
            if (prev && prev.source === p.source && prev.edited === p.edited && prev.start + prev.length === p.start) prev.length += p.length;
            else merged.push({...p})
        }
        this.pieces = merged;
        this.index()
    }
    edit(start, remove, bytes, before, after) {
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(remove) || start < 0 || remove < 0 || start + remove > this.size) throw Error(tr('Ungültiger Byte-Bereich.'));
        if (!remove && !bytes.length) return false;
        const added = this.appendBytes(bytes),
        removed = this.spans(start, start + remove),
        oldRevision = this.revision,
        newRevision = ++this.nextRevision;
        this.splice(start, remove, added);
        this.undoStack.push({
            start,
            removed,
            added,
            removedLength: remove,
            addedLength: bytes.length,
            before,
            after,
            oldRevision,
            newRevision
        });
        this.redoStack = [];
        this.revision = newRevision;
        return true
    }
    replaceAll(positions, remove, bytes, before, after) {
        if (!positions.length) return false;
        const oldPieces = this.pieces.slice(),
        added = this.appendBytes(bytes),
        out = [];
        let pos = 0;
        for (const start of positions) {
            for (const p of this.spans(pos, start)) out.push(p);
            for (const p of added) out.push(p);
            pos = start + remove
        }
        for (const p of this.spans(pos, this.size)) out.push(p);
        const merged = [];
        for (const p of out) {
            const prev = merged[merged.length - 1];
            if (prev && prev.source === p.source && prev.edited === p.edited && prev.start + prev.length === p.start) prev.length += p.length;
            else merged.push({...p})
        }
        const oldRevision = this.revision,
        newRevision = ++this.nextRevision;
        this.pieces = merged;
        this.index();
        this.undoStack.push({
            batch: true,
            oldPieces,
            newPieces: merged.slice(),
            before,
            after,
            oldRevision,
            newRevision
        });
        this.redoStack = [];
        this.revision = newRevision;
        return true
    }
    undo() {
        const op = this.undoStack.pop();
        if (!op) return null;
        if (op.batch) {
            this.pieces = op.oldPieces;
            this.index()
        } else this.splice(op.start, op.addedLength, op.removed);
        this.redoStack.push(op);
        this.revision = op.oldRevision;
        return op.before
    }
    redo() {
        const op = this.redoStack.pop();
        if (!op) return null;
        if (op.batch) {
            this.pieces = op.newPieces;
            this.index()
        } else this.splice(op.start, op.removedLength, op.added);
        this.undoStack.push(op);
        this.revision = op.newRevision;
        return op.after
    }
    reset() {
        this.pieces = this.file.size ? [{
            source: this.file,
            start: 0,
            length: this.file.size,
            edited: false
        }]: [];
        this.undoStack = [];
        this.redoStack = [];
        this.revision = 0;
        this.savedRevision = 0;
        this.index()
    }
    get dirty() {
        return this.revision !== this.savedRevision
    }
    get changed() {
        return this.revision !== 0
    }
    get name() {
        return this.file.name
    }
    async readRange(start, end, withFlags = false) {
        start = Math.max(0, Math.min(start, this.size));
        end = Math.max(start, Math.min(end, this.size));
        const bytes = new Uint8Array(end - start),
        flags = withFlags ? new Uint8Array(end - start): null;
        let pos = 0;
        for (const p of this.spans(start, end)) {
            const a = p.source instanceof Uint8Array ? p.source.subarray(p.start, p.start + p.length): typeof p.source.readRange === 'function' ? await p.source.readRange(p.start, p.start + p.length): await readBlobBytes(p.start === 0 && p.length === p.source.size ? p.source: p.source.slice(p.start, p.start + p.length));
            bytes.set(a, pos);
            if (flags && p.edited) flags.fill(1, pos, pos + p.length);
            pos += p.length
        }
        return withFlags ? {bytes, flags}: bytes
    }
    slice(start = 0, end = this.size) {
        return new Blob(this.spans(start, end).map(p => p.source instanceof Uint8Array ? p.source.subarray(p.start, p.start + p.length): p.source.slice(p.start, p.start + p.length)), {type: this.file.type || 'application/octet-stream'})
    }
}
