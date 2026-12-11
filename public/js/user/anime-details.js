import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { cancelAutoNext, closePlayerMenu, toggleScreenLock } from './player.js';
import { pushViewState } from './navigation.js';
import { getAnimeProgress } from './continue-watching.js';
import { renderSeasonView } from './episodes.js';
import { showToast } from '../core/utils.js';

// anime-details feature module.

export function activatePlayer(animeId) {
    const item = state.animeDatabase.find(a => a.id === animeId);
    if (!item)
        return;
    cancelAutoNext();
    closePlayerMenu();
    if (state.isScreenLocked)
        toggleScreenLock();
    state.currentAnimeId = animeId;
    pushViewState('player');
    document.getElementById('mainBrowseView').style.display = 'none';
    document.getElementById('masterStudioPage').style.display = 'none';
    document.getElementById('playerBox').style.display = 'block';
    document.body.classList.add('player-active');
    document.getElementById('currentAnimeTitle').innerText = item.title;
    const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);
    const saved = getAnimeProgress(animeId);
    if (saved) {
        const targetSeason = saved.season || 1;
        const seasonEps = (item.episodes || []).filter(e => (e.season || 1) === targetSeason);
        let idx = seasonEps.findIndex(e => e.ep === saved.epNum);
        if (idx === -1)
            idx = (saved.epIdx < seasonEps.length) ? saved.epIdx : 0;
        state.resumeTimestamp = saved.currentTime || 0;
        state.currentSeason = targetSeason;
        renderSeasonView(item, state.currentSeason, idx);
        if (state.resumeTimestamp > 5) {
            const mins = Math.floor(state.resumeTimestamp / 60);
            const secs = Math.floor(state.resumeTimestamp % 60).toString().padStart(2, '0');
            showToast(isMovie ? `Resuming Movie at ${mins}:${secs}` : `Resuming S${targetSeason} EP ${saved.epNum} at ${mins}:${secs}`);
        }
    }
    else {
        state.resumeTimestamp = 0;
        state.currentSeason = 1;
        renderSeasonView(item, 1, 0);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
}
