'use strict';

const { readFile, readFileSync } = require('node:fs');
const path = require('node:path');
const { createDownload } = require('./download.cjs');
const catalog = require('./catalog.json');

const prefix = 'dmdl-demo:';
const types = Object.keys(catalog);
const catalogId = 'demo-studio';
const artworkBase = baseUrl('DMDL_DEMO_ARTWORK_BASE_URL', 'http://127.0.0.1:1880');
const downloadBase = baseUrl('DMDL_DEMO_DOWNLOAD_BASE_URL', 'http://127.0.0.1:1880');
const titles = new Map();
const releases = new Map();
const artworkFiles = new Set();
const filenames = new Set();
const releaseProfiles = [
    { format: '2160p UHD BluRay REMUX HDR10 TrueHD Atmos 7.1', group: 'DemoOrbit', subtitles: 'ENG, SPA, POR (BR), CHS', seeders: 84, cached: true },
    { format: '2160p WEB-DL Dolby Vision HEVC DDP 5.1', group: 'DemoStudio', subtitles: 'ENG, SPA, POR (BR)', seeders: 216, cached: true },
    { format: '2160p WEBRip SDR AV1 AAC 2.0', group: 'DemoFrame', subtitles: 'ENG SDH', seeders: 39, cached: false },
    { format: '1080p BluRay REMUX DTS-HD MA 5.1', group: 'DemoOrbit', subtitles: 'ENG, JPN', seeders: 97, cached: true },
    { format: '1080p BluRay x265 DTS 5.1', group: 'DemoFrame', subtitles: 'ENG, SPA', seeders: 132, cached: true },
    { format: '1080p WEB-DL H.264 DDP 5.1', group: 'DemoStudio', subtitles: 'ENG, POR (BR), SPA', seeders: 348, cached: true },
    { format: '1080p WEBRip AV1 AAC 2.0', group: 'DemoPixel', subtitles: 'ENG forced', seeders: 56, cached: false },
    { format: '720p WEB-DL H.264 AAC 2.0', group: 'DemoStudio', subtitles: 'ENG', seeders: 174, cached: true },
    { format: '720p HDTV x264 AAC 2.0', group: 'DemoPixel', subtitles: 'None', seeders: 18, cached: false },
    { format: '480p DVDRip x264 AAC 2.0', group: 'DemoArchive', subtitles: 'None', seeders: 7, cached: false },
];

for (const [type, entries] of Object.entries(catalog)) {
    for (const title of entries) {
        const id = prefix + title.slug;
        const poster = `${title.slug}-poster.webp`;
        const background = `${title.slug}-background.webp`;
        artworkFiles.add(poster);
        artworkFiles.add(background);

        const meta = {
            id,
            type,
            name: title.name,
            year: title.year,
            description: title.description,
            poster: `${artworkBase}/artwork/${poster}`,
            background: `${artworkBase}/artwork/${background}`,
        };
        if (title.episodes) {
            meta.videos = title.episodes.map((episode, index) => {
                const number = index + 1;
                const videoId = `${id}:1:${number}`;
                const stem = `${title.slug}.S01E${String(number).padStart(2, '0')}`;
                addReleases(type, videoId, stem);
                return {
                    id: videoId,
                    season: 1,
                    episode: number,
                    title: episode.name,
                    overview: episode.description,
                    thumbnail: meta.background,
                };
            });
        } else {
            addReleases(type, id, `${title.slug}.${title.year}`);
        }
        titles.set(id, meta);
    }
}

const clip = readFileSync(path.join(__dirname, 'assets', 'demo-clip.mp4'));
if (clip.length >= 10_000_000) {
    throw new Error('The demo clip must be smaller than 10 MB');
}
const download = createDownload(clip, filenames, Number(process.env.DMDL_DEMO_DOWNLOAD_SECONDS || 30));

function baseUrl(variable, fallback) {
    const url = new URL(process.env[variable] || fallback);
    if (!['http:', 'https:'].includes(url.protocol) || url.search || url.hash || url.username || url.password) {
        throw new Error(`${variable} must be an HTTP base URL`);
    }
    return url.href.replace(/\/+$/, '');
}

function addReleases(type, id, stem) {
    const variants = releaseProfiles.map(profile => {
        const releaseName = `${stem}.${profile.format.replaceAll(' ', '.')}-${profile.group}`;
        const filename = `${releaseName}.mp4`;
        filenames.add(filename);
        return { ...profile, releaseName, filename };
    });
    releases.set(id, { type, variants });
    // Keep prior demo URLs valid for downloads already queued or paused.
    filenames.add(`${stem}.mp4`);
}

function json(msg, payload, statusCode = 200) {
    msg.statusCode = statusCode;
    msg.headers = { 'Content-Type': 'application/json' };
    msg.payload = payload;
    return msg;
}

function manifest(msg, isMetadata) {
    return json(msg, {
        id: isMetadata ? 'dev.dmdl.demo.metadata' : 'dev.dmdl.demo.search',
        name: isMetadata ? 'Demo Studio Metadata' : 'Demo Studio Releases',
        description: isMetadata ? 'Original fictional titles for the dmdl demo.' : 'Original local test downloads for the dmdl demo.',
        version: '1.0.0',
        types,
        resources: isMetadata ? ['catalog', 'meta'] : ['stream'],
        idPrefixes: [prefix],
        catalogs: isMetadata ? types.map(type => ({
            type, id: catalogId, name: 'Demo Studio', extra: [{ name: 'search', isRequired: false }],
        })) : [],
    });
}

function list(msg) {
    const { type, id, extra } = msg.req.params;
    if (!types.includes(type) || id !== catalogId) return json(msg, { metas: [] });
    if (extra && !extra.startsWith('search=')) return json(msg, { metas: [] });

    const query = extra?.slice('search='.length).trim().toLowerCase() || '';
    const metas = catalog[type]
        .filter(title => title.name.toLowerCase().includes(query))
        .map(title => {
            const { videos, ...preview } = titles.get(prefix + title.slug);
            return preview;
        });
    return json(msg, { metas });
}

function details(msg) {
    const { type, id } = msg.req.params;
    const meta = titles.get(id);
    return meta?.type === type ? json(msg, { meta }) : json(msg, { error: 'Unknown title' }, 404);
}

function streams(msg) {
    const { type, id } = msg.req.params;
    const release = releases.get(id);
    if (release?.type !== type) return json(msg, { streams: [] });

    return json(msg, {
        streams: release.variants.map(({ format, group, subtitles, seeders, cached, releaseName, filename }) => ({
            name: group,
            title: `${format} · ${group} · Subs: ${subtitles} · Seeders: ${seeders}`,
            url: `${downloadBase}/files/${filename}`,
            behaviorHints: { filename, videoSize: clip.length },
            streamData: { releaseName, seeders },
            cached,
        })),
    });
}

function artwork(msg, done) {
    const { filename } = msg.req.params;
    if (!artworkFiles.has(filename)) {
        done(json(msg, { error: 'Unknown artwork' }, 404));
        return;
    }
    readFile(path.join(__dirname, 'assets', 'artwork', filename), (error, content) => {
        if (error) {
            done(json(msg, { error: 'Artwork is unavailable' }, 404));
            return;
        }
        msg.headers = { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=3600' };
        msg.payload = content;
        done(msg);
    });
}

module.exports = { manifest, list, details, streams, artwork, download };
