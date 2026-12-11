import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { renderAnimeGrid } from './home.js';

// filters feature module.

// ================= GENRE & MOVIE FILTER =================
export function selectGenreFilter(genre, btnEl) {
    state.activeGenreFilter = genre;
    document.querySelectorAll('.genre-pill').forEach(btn => btn.classList.remove('active'));
    if (btnEl)
        btnEl.classList.add('active');
    applyCatalogFilters();
}


export function applyCatalogFilters() {
    const query = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
    const heading = document.getElementById('catalogHeading');
    const filtered = state.animeDatabase.filter(a => {
        const titleMatch = (a.title || '').toLowerCase().includes(query);
        const genreStr = (a.genre || '').toLowerCase();
        const queryGenreMatch = genreStr.includes(query);
        let pillMatch = true;
        if (state.activeGenreFilter === 'MOVIE') {
            pillMatch = (a.contentType === 'MOVIE' || a.isMovie === true);
        }
        else if (state.activeGenreFilter !== 'ALL') {
            pillMatch = genreStr.includes(state.activeGenreFilter.toLowerCase());
        }
        return (titleMatch || queryGenreMatch) && pillMatch;
    });
    if (heading) {
        if (state.activeGenreFilter === 'ALL') {
            heading.innerText = `TAMIL DUBBED COLLECTION (${filtered.length})`;
        }
        else if (state.activeGenreFilter === 'MOVIE') {
            heading.innerText = `TAMIL DUBBED MOVIES (${filtered.length})`;
        }
        else {
            heading.innerText = `${state.activeGenreFilter.toUpperCase()} ANIME (${filtered.length})`;
        }
    }
    renderAnimeGrid(filtered);
}
