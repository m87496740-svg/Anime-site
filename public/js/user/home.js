import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { applyCatalogFilters } from './filters.js';
import { renderContinueWatching } from './continue-watching.js';
import { filterOwnerAnimeList, populateAnimeDropdown, renderManageList } from '../admin/anime-manager.js';
import { populateAnimeTitleDatalist } from '../admin/keyword-manager.js';
import { updateBotDownloadButtons } from './downloads.js';
import { escapeHtml, getSafePosterUrl, isEpisodeNew } from '../core/utils.js';
import { activatePlayer } from './anime-details.js';

// home feature module.

export function loadInstantCache() {
    try {
        const cached = localStorage.getItem(state.CACHE_KEY);
        if (cached) {
            state.animeDatabase = JSON.parse(cached);
            applyCatalogFilters();
            renderContinueWatching();
            populateAnimeDropdown();
            filterOwnerAnimeList();
            renderManageList();
            populateAnimeTitleDatalist();
            if (state.currentAnimeId) {
                updateBotDownloadButtons(state.currentAnimeId, state.currentSeason);
            }
        }
    }
    catch (e) { }
}


export function initRealtimeSync() {
    db.collection("animes").onSnapshot((snapshot) => {
        const freshList = [];
        snapshot.forEach((doc) => freshList.push({ id: doc.id, ...doc.data() }));
        state.animeDatabase = freshList;
        try {
            localStorage.setItem(state.CACHE_KEY, JSON.stringify(freshList));
        }
        catch (e) { }
        applyCatalogFilters();
        renderContinueWatching();
        populateAnimeDropdown();
        filterOwnerAnimeList();
        renderManageList();
        populateAnimeTitleDatalist();
        if (state.currentAnimeId) {
            updateBotDownloadButtons(state.currentAnimeId, state.currentSeason);
        }
    }, (error) => console.error("Firestore sync error:", error));
}


export function getCardBadgeLabel(item) {
    const eps = item.episodes || [];
    if (eps.length === 0)
        return 'SOON';
    const seasons = [...new Set(eps.map(e => e.season || 1))].sort((a, b) => a - b);
    if (seasons.length > 1) {
        return `S${seasons[0]}–S${seasons[seasons.length - 1]} • ${eps.length} EPS`;
    }
    return `${eps.length} ${eps.length === 1 ? 'EP' : 'EPS'}`;
}


export function renderAnimeGrid(list) {
    const grid = document.getElementById('animeGrid');
    if (!grid)
        return;
    grid.innerHTML = '';
    if (!list || list.length === 0) {
        grid.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem; padding: 20px; text-align: center; grid-column: span 2;">No anime or movie found.</p>';
        return;
    }
    const fragment = document.createDocumentFragment();
    list.forEach((item, index) => {
        const card = document.createElement('div');
        card.className = 'anime-card';
        const loadPriority = index < 6 ? 'eager' : 'lazy';
        const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);
        const hasNewEp = !isMovie && (item.episodes || []).some(ep => isEpisodeNew(ep));
        let topRightBadge = '';
        if (isMovie) {
            const mColor = /^#[0-9a-fA-F]{3,8}$/.test(item.movieTagColor || '') ? item.movieTagColor : '#f59e0b';
            topRightBadge = `<span class="badge-movie-custom" style="color: ${mColor}; border-color: ${mColor};">MOVIE</span>`;
        }
        else {
            topRightBadge = `<span class="badge-ep-count">${escapeHtml(getCardBadgeLabel(item))}</span>`;
        }
        const bottomNewBadge = hasNewEp ? `<span class="badge-card-new-ep">NEW EP</span>` : '';
        const posterSrc = getSafePosterUrl(item.poster, item.title || "Poster");
        card.innerHTML = `
      <div class="poster-wrap">
        <span class="badge-tamil">TAMIL</span>
        ${topRightBadge}
        ${bottomNewBadge}
        <img src="${escapeHtml(posterSrc)}" alt="${escapeHtml(item.title)}" loading="${loadPriority}" decoding="async" draggable="false">
      </div>
      <div class="card-meta">
        <h3>${escapeHtml(item.title)}</h3>
        <span class="genre-tag">${escapeHtml(item.genre || 'Anime')}</span>
      </div>
    `;
        card.onclick = () => activatePlayer(item.id);
        fragment.appendChild(card);
    });
    grid.appendChild(fragment);
}
