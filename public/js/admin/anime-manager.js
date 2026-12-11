import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { clearNewBadgesForAnime, removeSingleEpisode, setUploadMode, startEditEpisode, updateBulkPreview } from './episode-manager.js';
import { escapeHtml, isAuthorizedOwnerDevice, isEpisodeNew, showToast } from '../core/utils.js';
import { clearAnimeProgress } from '../user/continue-watching.js';
import { closePlayerViewUI } from '../user/player.js';

// anime-manager feature module.

// ================= OWNER STUDIO: MOVIE MODE & OUTLINED BOX TAG =================
export function setContentType(type) {
    state.selectedContentType = type;
    const seriesBtn = document.getElementById('typeSeriesBtn');
    const movieBtn = document.getElementById('typeMovieBtn');
    const colorBox = document.getElementById('movieColorConfig');
    const uploadTabs = document.getElementById('uploadModeTabs');
    const seasonEpRow = document.getElementById('seasonEpRow');
    const bulkGroup = document.getElementById('bulkUrlInputGroup');
    const singleGroup = document.getElementById('streamUrlInputGroup');
    const streamLabel = document.getElementById('streamUrlLabel');
    const submitBtn = document.getElementById('submitContentBtn');
    if (type === 'MOVIE') {
        if (seriesBtn)
            seriesBtn.classList.remove('active');
        if (movieBtn)
            movieBtn.classList.add('active');
        if (colorBox)
            colorBox.style.display = 'block';
        pickMovieColor(state.selectedMovieColor);
        if (!state.editingAnimeId) {
            if (uploadTabs)
                uploadTabs.style.display = 'none';
            if (seasonEpRow)
                seasonEpRow.style.display = 'none';
            if (bulkGroup)
                bulkGroup.style.display = 'none';
            if (singleGroup)
                singleGroup.style.display = 'block';
            if (streamLabel)
                streamLabel.innerText = 'Movie Stream / Direct Video URL';
            if (submitBtn)
                submitBtn.innerText = 'PUBLISH FULL MOVIE';
        }
    }
    else {
        if (seriesBtn)
            seriesBtn.classList.add('active');
        if (movieBtn)
            movieBtn.classList.remove('active');
        if (colorBox)
            colorBox.style.display = 'none';
        if (!state.editingAnimeId && !state.editingEpisodeRef) {
            if (uploadTabs)
                uploadTabs.style.display = 'grid';
            if (seasonEpRow)
                seasonEpRow.style.display = 'grid';
            if (streamLabel)
                streamLabel.innerText = 'Stream / Direct Video URL';
            setUploadMode(state.currentUploadMode);
        }
    }
}


export function pickMovieColor(hex) {
    state.selectedMovieColor = /^#[0-9a-fA-F]{3,8}$/.test(hex || '') ? hex : '#f59e0b';
    const colorInput = document.getElementById('upMovieColor');
    const preview = document.getElementById('movieBadgePreview');
    if (colorInput)
        colorInput.value = state.selectedMovieColor;
    if (preview) {
        preview.style.color = state.selectedMovieColor;
        preview.style.borderColor = state.selectedMovieColor;
    }
}


export function filterOwnerAnimeList() {
    const searchInput = document.getElementById('ownerAnimeSearch');
    const dropdown = document.getElementById('animeSelectDropdown');
    if (!dropdown)
        return;
    const query = searchInput ? searchInput.value.trim().toLowerCase() : '';
    if (!query)
        return;
    const match = state.animeDatabase.find(a => (a.title || '').toLowerCase().includes(query) || (a.genre && a.genre.toLowerCase().includes(query)));
    if (match && dropdown.value !== match.id) {
        dropdown.value = match.id;
        handleAnimeDropdownChange();
    }
}


export function populateAnimeDropdown() {
    const dropdown = document.getElementById('animeSelectDropdown');
    if (!dropdown)
        return;
    const currentVal = dropdown.value;
    dropdown.innerHTML = '<option value="NEW">+ Add New Anime / Movie</option>';
    state.animeDatabase.forEach(item => {
        const opt = document.createElement('option');
        opt.value = item.id;
        const isMovie = (item.contentType === 'MOVIE' || item.isMovie);
        opt.innerText = isMovie ? `[MOVIE] ${item.title}` : `${item.title} (${(item.episodes || []).length} Eps)`;
        dropdown.appendChild(opt);
    });
    if (currentVal && (currentVal === 'NEW' || state.animeDatabase.some(a => a.id === currentVal))) {
        dropdown.value = currentVal;
    }
    else {
        dropdown.value = 'NEW';
    }
    handleAnimeDropdownChange();
}


export function handleAnimeDropdownChange() {
    const dropdown = document.getElementById('animeSelectDropdown');
    const selected = dropdown.value;
    if (state.editingAnimeId || state.editingEpisodeRef) {
        state.editingAnimeId = null;
        state.editingEpisodeRef = null;
        document.getElementById('upStreamUrl').value = '';
        const submitBtn = document.getElementById('submitContentBtn');
        submitBtn.style.background = '';
        document.getElementById('cancelEditBtn').style.display = 'none';
    }
    const titleGroup = document.getElementById('titleInputGroup');
    const posterGroup = document.getElementById('posterInputGroup');
    const genreGroup = document.getElementById('genreInputGroup');
    const typeGroup = document.getElementById('contentTypeGroup');
    const epNumInput = document.getElementById('upEpNum');
    const seasonInput = document.getElementById('upSeasonNum');
    if (selected === 'NEW') {
        titleGroup.style.display = 'block';
        posterGroup.style.display = 'block';
        genreGroup.style.display = 'block';
        typeGroup.style.display = 'block';
        document.getElementById('upTitle').value = '';
        document.getElementById('upPoster').value = '';
        document.getElementById('upGenre').value = '';
        setContentType('SERIES');
        seasonInput.value = '1';
        epNumInput.value = '1';
    }
    else {
        const item = state.animeDatabase.find(a => a.id === selected);
        if (item) {
            titleGroup.style.display = 'none';
            posterGroup.style.display = 'none';
            genreGroup.style.display = 'none';
            typeGroup.style.display = 'none';
            const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);
            if (isMovie) {
                state.selectedContentType = 'MOVIE';
                document.getElementById('uploadModeTabs').style.display = 'none';
                document.getElementById('seasonEpRow').style.display = 'none';
                document.getElementById('bulkUrlInputGroup').style.display = 'none';
                document.getElementById('streamUrlInputGroup').style.display = 'block';
                document.getElementById('streamUrlLabel').innerText = 'Replace Movie Stream URL';
                document.getElementById('submitContentBtn').innerText = 'UPDATE MOVIE LINK';
            }
            else {
                state.selectedContentType = 'SERIES';
                document.getElementById('uploadModeTabs').style.display = 'grid';
                document.getElementById('seasonEpRow').style.display = 'grid';
                setUploadMode(state.currentUploadMode);
                const allEps = item.episodes || [];
                const currentSeasonInputVal = parseInt(seasonInput.value) || 1;
                const seasonEps = allEps.filter(e => (e.season || 1) === currentSeasonInputVal);
                epNumInput.value = seasonEps.length + 1;
            }
        }
    }
    updateBulkPreview();
    renderManageList();
}


export function startEditAnime(animeId) {
    const item = state.animeDatabase.find(a => a.id === animeId);
    if (!item)
        return;
    state.editingAnimeId = animeId;
    state.editingEpisodeRef = null;
    document.getElementById('uploadModeTabs').style.display = 'none';
    document.getElementById('titleInputGroup').style.display = 'block';
    document.getElementById('posterInputGroup').style.display = 'block';
    document.getElementById('genreInputGroup').style.display = 'block';
    document.getElementById('contentTypeGroup').style.display = 'block';
    document.getElementById('upTitle').value = item.title || '';
    document.getElementById('upPoster').value = item.poster || '';
    document.getElementById('upGenre').value = item.genre || '';
    const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);
    state.selectedMovieColor = item.movieTagColor || '#f59e0b';
    setContentType(isMovie ? 'MOVIE' : 'SERIES');
    document.getElementById('seasonEpRow').style.display = 'none';
    document.getElementById('streamUrlInputGroup').style.display = 'none';
    document.getElementById('bulkUrlInputGroup').style.display = 'none';
    const submitBtn = document.getElementById('submitContentBtn');
    submitBtn.innerText = 'SAVE INFO & TAG';
    submitBtn.style.background = '#10b981';
    document.getElementById('cancelEditBtn').style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
}


export function resetFormState() {
    state.editingAnimeId = null;
    state.editingEpisodeRef = null;
    document.getElementById('upTitle').value = '';
    document.getElementById('upPoster').value = '';
    document.getElementById('upGenre').value = '';
    document.getElementById('upStreamUrl').value = '';
    document.getElementById('upBulkUrls').value = '';
    const submitBtn = document.getElementById('submitContentBtn');
    submitBtn.style.background = '';
    document.getElementById('cancelEditBtn').style.display = 'none';
    handleAnimeDropdownChange();
}


export function renderManageList() {
    const listContainer = document.getElementById('manageList');
    const dropdown = document.getElementById('animeSelectDropdown');
    const heading = document.getElementById('manageSectionHeading');
    if (!listContainer || !dropdown)
        return;
    listContainer.innerHTML = '';
    const selectedId = dropdown.value;
    if (!selectedId || selectedId === 'NEW') {
        if (heading)
            heading.innerText = 'SELECTED TITLE DETAILS';
        listContainer.innerHTML = '<p style="font-size: 0.78rem; color: var(--text-muted); text-align: center; padding: 14px; background: #090a0f; border-radius: 8px; border: 1px dashed var(--surface-border);">Select an anime or movie above to manage its episodes, links, and tags.</p>';
        return;
    }
    const item = state.animeDatabase.find(a => a.id === selectedId);
    if (!item)
        return;
    const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);
    if (heading)
        heading.innerText = `MANAGE: ${(item.title || '').toUpperCase()}`;
    const card = document.createElement('div');
    card.className = 'manage-item';
    const hasNew = !isMovie && (item.episodes || []).some(ep => isEpisodeNew(ep));
    const clearNewBtnHtml = hasNew
        ? `<button type="button" onclick="clearNewBadgesForAnime('${escapeHtml(item.id)}')" style="background: #7e22ce; color: #fff; border: none; padding: 5px 8px; border-radius: 6px; font-size: 0.72rem; font-weight: 600; cursor: pointer;">Clear NEW</button>`
        : '';
    const header = document.createElement('div');
    header.style.display = 'flex';
    header.style.justifyContent = 'space-between';
    header.style.alignItems = 'center';
    header.style.flexWrap = 'wrap';
    header.style.gap = '6px';
    const title = document.createElement('strong');
    title.style.color = '#fff';
    title.style.fontSize = '0.9rem';
    title.textContent = `${isMovie ? '[MOVIE] ' : ''}${item.title || ''}`;
    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '6px';
    actions.style.flexWrap = 'wrap';
    function createActionButton(text, callback) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = text;
        button.addEventListener('click', callback);
        return button;
    }
    if (hasNew) {
        const clearButton = createActionButton('Clear NEW', () => clearNewBadgesForAnime(item.id));
        clearButton.style.cssText =
            'background:#7e22ce;color:#fff;border:none;padding:5px 8px;border-radius:6px;font-size:0.72rem;font-weight:600;cursor:pointer;';
        actions.appendChild(clearButton);
    }
    const editButton = createActionButton('鉁� Edit Info / Tag', () => startEditAnime(item.id));
    editButton.style.cssText =
        'background:#2563eb;color:#fff;border:none;padding:5px 9px;border-radius:6px;font-size:0.72rem;font-weight:600;cursor:pointer;';
    const deleteButton = createActionButton(isMovie ? 'Delete Movie' : 'Delete Series', () => removeAnime(item.id));
    deleteButton.className = 'btn-delete';
    actions.appendChild(editButton);
    actions.appendChild(deleteButton);
    header.appendChild(title);
    header.appendChild(actions);
    card.appendChild(header);
    const epWrap = document.createElement('div');
    epWrap.style.display = 'flex';
    epWrap.style.flexWrap = 'wrap';
    epWrap.style.gap = '6px';
    epWrap.style.marginTop = '8px';
    const eps = item.episodes || [];
    if (eps.length === 0) {
        epWrap.innerHTML = '<span style="font-size: 0.74rem; color: #7e8b9b;">No stream link uploaded yet</span>';
    }
    else if (isMovie) {
        const badge = document.createElement('span');
        badge.className = 'ep-chip';
        badge.innerHTML = `<span class="ep-edit-label">鉁� Edit Full Movie Link</span>`;
        badge.onclick = (e) => { e.stopPropagation(); startEditEpisode(item.id, 1, 1); };
        epWrap.appendChild(badge);
    }
    else {
        eps.forEach((ep) => {
            const sNum = ep.season || 1;
            const isNew = isEpisodeNew(ep);
            const badge = document.createElement('span');
            badge.className = `ep-chip ${isNew ? 'is-new-chip' : ''}`;
            badge.innerHTML = `
        <span class="ep-edit-label">鉁� S${escapeHtml(sNum)} EP${escapeHtml(ep.ep)}</span>
        ${isNew ? '<span class="chip-new-dot">NEW</span>' : ''}
        <span class="ep-del-x" style="color: #ff6b6b; font-weight: bold; padding-left: 4px;">鉁�</span>
      `;
            badge.querySelector('.ep-edit-label').onclick = (e) => { e.stopPropagation(); startEditEpisode(item.id, sNum, ep.ep); };
            badge.querySelector('.ep-del-x').onclick = (e) => { e.stopPropagation(); removeSingleEpisode(item.id, sNum, ep.ep); };
            epWrap.appendChild(badge);
        });
    }
    card.appendChild(epWrap);
    listContainer.appendChild(card);
}


export async function removeAnime(animeId) {
    if (!isAuthorizedOwnerDevice())
        return;
    if (!confirm("Are you sure you want to delete this ENTIRE anime / movie?"))
        return;
    try {
        await db.collection("animes").doc(animeId).delete();
        clearAnimeProgress(animeId);
        document.getElementById('animeSelectDropdown').value = 'NEW';
        handleAnimeDropdownChange();
        filterOwnerAnimeList();
        if (state.currentAnimeId === animeId)
            closePlayerViewUI();
        showToast("Removed completely", true);
    }
    catch (error) {
        showToast("Delete error: " + error.message, true);
    }
          }
