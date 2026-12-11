import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { cancelAutoNext, closePlayerMenu, mountStream, renderPlayerRecommendations } from './player.js';
import { updateBotDownloadButtons } from './downloads.js';
import { escapeHtml, isEpisodeNew } from '../core/utils.js';
import { getAnimeProgress } from './continue-watching.js';

// episodes feature module.

export function renderSeasonView(item, season, targetIdx = 0) {
    cancelAutoNext();
    closePlayerMenu();
    state.currentSeason = season;
    updateBotDownloadButtons(item.id, state.currentSeason);
    const allEps = item.episodes || [];
    const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);
    const sectionHead = document.getElementById('episodesSectionHead');
    const epCountEl = document.getElementById('totalEpCount');
    const listContainer = document.getElementById('epVerticalList');
    if (!listContainer)
        return;
    listContainer.innerHTML = '';
    if (isMovie) {
        if (sectionHead)
            sectionHead.style.display = 'none';
        listContainer.classList.add('is-movie-mode');
        const movieEp = allEps[0];
        state.currentEpIndex = 0;
        listContainer.innerHTML = `
      <div class="movie-player-banner">
        <div class="movie-player-left">
          <span class="movie-pill-tag">FULL MOVIE</span>
          <span class="movie-banner-title">${escapeHtml(item.title)}</span>
        </div>
        <span class="ep-playing-tag">PLAYING</span>
      </div>
    `;
        const prevBtn = document.getElementById('prevEpBtn');
        const nextBtn = document.getElementById('nextEpBtn');
        if (prevBtn)
            prevBtn.style.display = 'none';
        if (nextBtn)
            nextBtn.style.display = 'none';
        renderPlayerRecommendations(item.id, true);
        if (movieEp)
            mountStream(movieEp, true);
        return;
    }
    listContainer.classList.remove('is-movie-mode');
    renderPlayerRecommendations(item.id, false);
    if (sectionHead)
        sectionHead.style.display = 'flex';
    const prevBtn = document.getElementById('prevEpBtn');
    const nextBtn = document.getElementById('nextEpBtn');
    if (prevBtn)
        prevBtn.style.display = 'flex';
    if (nextBtn)
        nextBtn.style.display = 'flex';
    const availableSeasons = [...new Set(allEps.map(e => e.season || 1))].sort((a, b) => a - b);
    if (availableSeasons.length === 0)
        availableSeasons.push(1);
    const seasonEps = allEps.filter(e => (e.season || 1) === state.currentSeason);
    state.currentEpIndex = (targetIdx !== null && targetIdx < seasonEps.length) ? targetIdx : 0;
    if (epCountEl) {
        epCountEl.innerText = `Season ${state.currentSeason} • ${seasonEps.length} Episodes`;
    }
    const saved = getAnimeProgress(item.id);
    const prevSeasonNum = availableSeasons.filter(s => s < state.currentSeason).pop();
    if (prevSeasonNum) {
        const prevWrap = document.createElement('div');
        prevWrap.className = 'season-nav-wrap';
        const prevBtnEl = document.createElement('button');
        prevBtnEl.type = 'button';
        prevBtnEl.className = 'season-nav-btn prev-season';
        prevBtnEl.innerHTML = `<span class="season-pill-arrow">←</span> <span>Back to <span class="season-pill-highlight">Season ${escapeHtml(prevSeasonNum)}</span></span>`;
        prevBtnEl.onclick = () => renderSeasonView(item, prevSeasonNum, 0);
        prevWrap.appendChild(prevBtnEl);
        listContainer.appendChild(prevWrap);
    }
    if (seasonEps.length === 0) {
        listContainer.innerHTML += '<p style="font-size:0.8rem; color:var(--text-muted); padding:10px;">No episodes uploaded for this season.</p>';
    }
    else {
        seasonEps.forEach((ep, idx) => {
            const row = document.createElement('div');
            const isPlaying = (idx === state.currentEpIndex);
            const isSavedEp = saved && (saved.season || 1) === state.currentSeason && saved.epNum === ep.ep;
            const showNewCorner = isEpisodeNew(ep);
            row.className = `ep-row-item ${isPlaying ? 'active' : ''}`;
            row.id = `ep-row-${idx}`;
            const newCornerHtml = showNewCorner ? '<span class="ep-new-corner-tag">NEW</span>' : '';
            let rightBadge = '';
            if (isPlaying) {
                rightBadge = '<span class="ep-playing-tag">PLAYING</span>';
            }
            else if (isSavedEp && saved.currentTime > 5) {
                const m = Math.floor(saved.currentTime / 60);
                const s = Math.floor(saved.currentTime % 60).toString().padStart(2, '0');
                rightBadge = `<span class="ep-resume-tag">RESUME ${m}:${s}</span>`;
            }
            row.innerHTML = `
        ${newCornerHtml}
        <div class="ep-row-left">
          <span class="ep-badge-num">EP ${escapeHtml(ep.ep)}</span>
          <span class="ep-row-title">${escapeHtml(ep.title || `Episode ${ep.ep}`)}</span>
        </div>
        ${rightBadge}
      `;
            row.onclick = () => {
                state.currentEpIndex = idx;
                state.resumeTimestamp = (isSavedEp && saved.currentTime > 5) ? saved.currentTime : 0;
                renderSeasonView(item, state.currentSeason, idx);
            };
            listContainer.appendChild(row);
        });
    }
    const nextSeasonNum = availableSeasons.find(s => s > state.currentSeason);
    if (nextSeasonNum) {
        const nextWrap = document.createElement('div');
        nextWrap.className = 'season-nav-wrap';
        const nextBtnEl = document.createElement('button');
        nextBtnEl.type = 'button';
        nextBtnEl.className = 'season-nav-btn next-season';
        nextBtnEl.innerHTML = `<span>Watch <span class="season-pill-highlight">Season ${escapeHtml(nextSeasonNum)}</span></span> <span class="season-pill-arrow">→</span>`;
        nextBtnEl.onclick = () => {
            renderSeasonView(item, nextSeasonNum, 0);
            window.scrollTo({ top: 260, behavior: 'smooth' });
        };
        nextWrap.appendChild(nextBtnEl);
        listContainer.appendChild(nextWrap);
    }
    if (seasonEps.length > 0) {
        updatePlayerUIForSeason(seasonEps);
        setTimeout(() => {
            const activeRow = document.getElementById(`ep-row-${state.currentEpIndex}`);
            if (activeRow)
                activeRow.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }, 80);
    }
}


export function updatePlayerUIForSeason(episodes) {
    const prevBtn = document.getElementById('prevEpBtn');
    const nextBtn = document.getElementById('nextEpBtn');
    if (prevBtn)
        prevBtn.disabled = (state.currentEpIndex === 0);
    if (nextBtn)
        nextBtn.disabled = (state.currentEpIndex === episodes.length - 1);
    mountStream(episodes[state.currentEpIndex], false);
}


export function changeEpisode(direction) {
    cancelAutoNext();
    closePlayerMenu();
    const item = state.animeDatabase.find(a => a.id === state.currentAnimeId);
    if (!item || !item.episodes)
        return;
    const seasonEps = item.episodes.filter(e => (e.season || 1) === state.currentSeason);
    const nextIdx = state.currentEpIndex + direction;
    if (nextIdx >= 0 && nextIdx < seasonEps.length) {
        state.currentEpIndex = nextIdx;
        state.resumeTimestamp = 0;
        renderSeasonView(item, state.currentSeason, nextIdx);
    }
}
