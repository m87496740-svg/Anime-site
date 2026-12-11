import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';

// utils feature module.

export function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}


export function isSafeUrl(url, allowRelative = false) {
    const raw = String(url ?? "").trim();
    if (!raw)
        return false;
    if (allowRelative && (raw.startsWith("./") || raw.startsWith("../") || (raw.startsWith("/") && !raw.startsWith("//")))) {
        return true;
    }
    try {
        const parsed = new URL(raw, window.location.origin);
        return parsed.protocol === "https:" || parsed.protocol === "http:";
    }
    catch (e) {
        return false;
    }
}


export function getSafePosterUrl(poster, fallbackText = "Poster") {
    if (isSafeUrl(poster, true)) {
        return String(poster).trim();
    }
    return `https://via.placeholder.com/300x450/12151e/00f2fe?text=${encodeURIComponent(fallbackText)}`;
}


export function isAuthorizedOwnerDevice() {
    return Boolean(auth.currentUser);
}


// Helper: Check if an Episode should show the Purple NEW Badge
export function isEpisodeNew(ep) {
    if (!ep || !ep.isNew)
        return false;
    if (ep.addedAt && (Date.now() - ep.addedAt > state.NEW_EP_TTL_MS))
        return false;
    return true;
}


// ================= KEYWORDS MANAGER, EPISODE RANGES & BOT LINKS =================
export function normalizeAnimeKey(title) {
    return (title || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'anime';
}


export function getSeasonEpisodeRangeLabels(item, seasonNum) {
    const isMovie = Boolean(item && (item.contentType === 'MOVIE' || item.isMovie === true));
    if (isMovie) {
        return { batchRange: 'Movie', newRange: 'Full' };
    }
    const eps = (item && Array.isArray(item.episodes) ? item.episodes : [])
        .filter(e => (e.season || 1) === Number(seasonNum || 1))
        .map(e => Number(e.ep))
        .filter(n => !Number.isNaN(n))
        .sort((a, b) => a - b);
    if (eps.length === 0) {
        return { batchRange: 'Batch', newRange: 'Latest' };
    }
    const minEp = eps[0];
    const maxEp = eps[eps.length - 1];
    const batchRange = minEp === maxEp ? `EP ${minEp}` : `EP ${minEp}–${maxEp}`;
    const newEps = (item.episodes || [])
        .filter(e => (e.season || 1) === Number(seasonNum || 1) && isEpisodeNew(e))
        .map(e => Number(e.ep))
        .filter(n => !Number.isNaN(n))
        .sort((a, b) => a - b);
    let newRange = `EP ${maxEp}`;
    if (newEps.length > 0) {
        const nMin = newEps[0];
        const nMax = newEps[newEps.length - 1];
        newRange = nMin === nMax ? `EP ${nMin}` : `EP ${nMin}–${nMax}`;
    }
    return { batchRange, newRange };
}


export function resolveBotTargetUrl(rawVal, fallbackPayload) {
    const clean = (rawVal || '').trim();
    if (!clean) {
        return `https://t.me/${state.BOT_USERNAME}?start=${encodeURIComponent(fallbackPayload)}`;
    }
    if (/^https?:\/\//i.test(clean) && isSafeUrl(clean, false)) {
        return clean;
    }
    const payload = clean.replace(/^\?start=/i, '').replace(/^\/start\s+/i, '').trim();
    return `https://t.me/${state.BOT_USERNAME}?start=${encodeURIComponent(payload || fallbackPayload)}`;
}


export function showToast(message, isDanger = false) {
    const toast = document.getElementById('toastNotification');
    if (!toast)
        return;
    toast.innerText = message;
    toast.className = 'toast-box show' + (isDanger ? ' toast-danger' : '');
    setTimeout(() => toast.classList.remove('show'), 2600);
      }
