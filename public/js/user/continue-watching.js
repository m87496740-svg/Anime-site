import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { escapeHtml, getSafePosterUrl } from '../core/utils.js';
import { activatePlayer } from './anime-details.js';

// continue-watching feature module.

// ================= PER-ANIME WATCH HISTORY & CONTINUE WATCHING =================
export function getAllAnimeHistory() {
    try {
        return JSON.parse(localStorage.getItem(state.ANIME_HISTORY_KEY)) || {};
    }
    catch (e) {
        return {};
    }
}


export function getAnimeProgress(animeId) {
    return getAllAnimeHistory()[animeId] || null;
}


export function saveAnimeProgress(animeId, season, epIdx, epNum, time, duration) {
    if (!animeId)
        return;
    const all = getAllAnimeHistory();
    all[animeId] = { season, epIdx, epNum, currentTime: time, duration, updatedAt: Date.now() };
    try {
        localStorage.setItem(state.ANIME_HISTORY_KEY, JSON.stringify(all));
    }
    catch (e) { }
}


export function clearAnimeProgress(animeId) {
    if (!animeId)
        return;
    const all = getAllAnimeHistory();
    delete all[animeId];
    try {
        localStorage.setItem(state.ANIME_HISTORY_KEY, JSON.stringify(all));
    }
    catch (e) { }
    renderContinueWatching();
}


export function renderContinueWatching() {
    const section = document.getElementById('continueWatchingSection');
    const row = document.getElementById('continueWatchingRow');
    if (!section || !row)
        return;
    const historyMap = getAllAnimeHistory();
    const entries = Object.entries(historyMap)
        .map(([id, data]) => ({ id, ...data, anime: state.animeDatabase.find(a => a.id === id) }))
        .filter(item => item.anime && item.currentTime > 5)
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (entries.length === 0) {
        section.style.display = 'none';
        row.innerHTML = '';
        return;
    }
    section.style.display = 'block';
    row.innerHTML = '';
    entries.forEach(entry => {
        const mins = Math.floor(entry.currentTime / 60);
        const secs = Math.floor(entry.currentTime % 60).toString().padStart(2, '0');
        const isMovie = (entry.anime.contentType === 'MOVIE' || entry.anime.isMovie === true);
        const subLabel = isMovie ? `Movie • ${mins}:${secs}` : `S${entry.season || 1} EP ${entry.epNum} • ${mins}:${secs}`;
        const posterSrc = getSafePosterUrl(entry.anime.poster, entry.anime.title || "Anime");
        const card = document.createElement('div');
        card.className = 'continue-card';
        card.innerHTML = `
      <img src="${escapeHtml(posterSrc)}" alt="${escapeHtml(entry.anime.title)}" class="continue-thumb" loading="lazy" draggable="false">
      <div class="continue-info">
        <h4>${escapeHtml(entry.anime.title)}</h4>
        <p>${escapeHtml(subLabel)}</p>
      </div>
      <button type="button" class="continue-dismiss" title="Remove">✕</button>
    `;
        card.querySelector('.continue-dismiss').onclick = (e) => {
            e.stopPropagation();
            clearAnimeProgress(entry.id);
        };
        card.onclick = () => activatePlayer(entry.id);
        row.appendChild(card);
    });
}
