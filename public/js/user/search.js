import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { applyCatalogFilters } from './filters.js';

// search feature module.

export function handleSearch() {
    clearTimeout(state.searchDebounceTimer);
    state.searchDebounceTimer = setTimeout(() => {
        applyCatalogFilters();
    }, 150);
}
