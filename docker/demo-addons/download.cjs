'use strict';

const { createHash } = require('node:crypto');

const chunkSize = 16 * 1024;

function byteRange(header, size) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(header);
    if (!match || (!match[1] && !match[2])) return null;

    const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
    return start <= end ? { start, end } : null;
}

function createDownload(clip, filenames, seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) {
        throw new Error('DMDL_DEMO_DOWNLOAD_SECONDS must be a non-negative number');
    }

    const etag = `"${createHash('sha256').update(clip).digest('hex')}"`;
    const groups = new Map();

    return function download(req, res) {
        const { filename } = req.params;
        if (!filenames.has(filename)) {
            res.statusCode = 404;
            res.end();
            return;
        }

        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('ETag', etag);
        const rangeHeader = req.headers.range;
        const ifRange = req.headers['if-range'];
        const useRange = rangeHeader && (!ifRange || ifRange === etag);
        const range = useRange ? byteRange(rangeHeader, clip.length) : { start: 0, end: clip.length - 1 };
        if (!range) {
            res.statusCode = 416;
            res.setHeader('Content-Range', `bytes */${clip.length}`);
            res.end();
            return;
        }

        const body = clip.subarray(range.start, range.end + 1);
        res.statusCode = useRange ? 206 : 200;
        if (useRange) res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${clip.length}`);
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Content-Length', body.length);

        if (req.method === 'HEAD') {
            res.end();
        } else if (seconds === 0) {
            res.end(body);
        } else {
            const group = groups.get(filename) || { count: 0 };
            groups.set(filename, group);
            group.count += 1;
            res.once('close', () => {
                group.count -= 1;
                if (group.count === 0) groups.delete(filename);
            });
            res.flushHeaders();
            sendPaced(res, body, group, seconds * 1000 / clip.length);
        }
    };
}

function sendPaced(res, body, group, millisecondsPerByte) {
    let offset = 0;
    let timer;

    function next() {
        if (res.destroyed) return;
        const chunk = body.subarray(offset, offset + chunkSize);
        const delay = chunk.length * millisecondsPerByte * group.count;
        timer = setTimeout(() => {
            offset += chunk.length;
            if (offset === body.length) {
                res.end(chunk);
            } else if (res.write(chunk)) {
                next();
            } else {
                res.once('drain', next);
            }
        }, delay);
    }

    res.once('close', () => {
        clearTimeout(timer);
        res.removeListener('drain', next);
    });
    next();
}

module.exports = { createDownload };
