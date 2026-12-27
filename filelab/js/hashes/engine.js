'use strict';

// Incremental MD5, CRC32, Adler-32 and hash factory.

// Incremental MD5, CRC32 and Adler32. Hashing operates on fixed-size blocks.
class MD5 {
    constructor() {
        this.h = new Uint32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476]);
        this.tail = new Uint8Array(64);
        this.used = 0;
        this.length = 0;
        this.words = new Uint32Array(16)
    }
    update(a) {
        this.length += a.length;
        let i = 0;
        if (this.used) {
            let n = Math.min(64 - this.used, a.length);
            this.tail.set(a.subarray(0, n), this.used);
            this.used += n;
            i = n;
            if (this.used === 64) {
                this.block(this.tail, 0);
                this.used = 0
            }
        }
        for (; i + 64 <= a.length; i += 64) this.block(a, i);
        if (i < a.length) {
            this.tail.set(a.subarray(i), 0);
            this.used = a.length - i
        }
        return this
    }
    block(a, o) {
        const w = this.words;
        for (let i = 0; i < 16; i++) {
            const j = o + i * 4;
            w[i] = a[j] | a[j + 1] << 8 | a[j + 2] << 16 | a[j + 3] << 24
        }
        let [A, B, C, D] = this.h;
        for (let i = 0; i < 64; i++) {
            let f,
            g;
            if (i < 16) {
                f = (B & C) | (~B & D);
                g = i
            } else if (i < 32) {
                f = (D & B) | (~D & C);
                g = (5 * i + 1) % 16
            } else if (i < 48) {
                f = B ^ C ^ D;
                g = (3 * i + 5) % 16
            } else {
                f = C ^ (B | ~D);
                g = (7 * i) % 16
            }
            let sum = (A + f + MD5.K[i] + w[g]) | 0,
            s = MD5.S[i],
            tmp = D;
            D = C;
            C = B;
            B = (B + ((sum << s) | (sum >>> (32 - s)))) | 0;
            A = tmp
        }
        this.h[0] += A;
        this.h[1] += B;
        this.h[2] += C;
        this.h[3] += D
    }
    digest() {
        const bits = BigInt(this.length) * 8n,
        pad = new Uint8Array(this.used < 56 ? 64 - this.used: 128 - this.used);
        pad[0] = 128;
        for (let i = 0; i < 8; i++) pad[pad.length - 8 + i] = Number((bits >> BigInt(8 * i)) & 255n);
        this.update(pad);
        return Array.from(this.h, n => [0, 8, 16, 24].map(s => ((n >>> s) & 255).toString(16).padStart(2, '0')).join('')).join('')
    }
}

MD5.K = Uint32Array.from({length: 64},(_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296));

MD5.S = [...[7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22], ...[5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20], ...[4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23], ...[6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21]];

const StreamCRC = Uint32Array.from({length: 256},(_, i) => {
    let c = i;
    for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1): c >>> 1;
    return c >>> 0
});

const streamHashNames = ['CRC32', 'Adler-32', 'MD5', 'SHA-1', 'SHA-224', 'SHA-256', 'SHA-384', 'SHA-512', 'RIPEMD-160'];

function makeHasher(name) {
    if (name === 'MD5') return new MD5();
    if (name === 'CRC32') {
        let c = 0xffffffff;
        return {
            update(a) {
                for (let i = 0; i < a.length; i++) c = StreamCRC[(c ^ a[i]) & 255] ^ (c >>> 8)
            },
            digest() {
                return ((c ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0')
            }
        }
    }
    if (name === 'Adler-32') {
        let s1 = 1,
        s2 = 0;
        return {
            update(a) {
                for (let i = 0; i < a.length; i++) {
                    s1 += a[i];
                    s2 += s1;
                    if (i % 4096 === 4095) {
                        s1 %= 65521;
                        s2 %= 65521
                    }
                }
                s1 %= 65521;
                s2 %= 65521
            },
            digest() {
                return (((s2 << 16) | s1) >>> 0).toString(16).padStart(8, '0')
            }
        }
    }
    const key = name.toLowerCase().replace('-', '');
    return EmbeddedHash[key]()
}
