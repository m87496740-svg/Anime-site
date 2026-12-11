import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { isAuthorizedOwnerDevice, isSafeUrl, showToast } from '../core/utils.js';
import { filterOwnerAnimeList, handleAnimeDropdownChange, resetFormState } from './anime-manager.js';

// episode-manager feature module.

export function setUploadMode(mode) {
    if (state.editingAnimeId || state.editingEpisodeRef || state.selectedContentType === 'MOVIE')
        return;
    state.currentUploadMode = mode;
    const bulkBtn = document.getElementById('modeBulkBtn');
    const singleBtn = document.getElementById('modeSingleBtn');
    const bulkGroup = document.getElementById('bulkUrlInputGroup');
    const singleGroup = document.getElementById('streamUrlInputGroup');
    const epLabel = document.getElementById('epNumLabel');
    const submitBtn = document.getElementById('submitContentBtn');
    if (mode === 'BULK') {
        if (bulkBtn)
            bulkBtn.classList.add('active');
        if (singleBtn)
            singleBtn.classList.remove('active');
        if (bulkGroup)
            bulkGroup.style.display = 'block';
        if (singleGroup)
            singleGroup.style.display = 'none';
        if (epLabel)
            epLabel.innerText = 'Start From Episode';
        if (submitBtn)
            submitBtn.innerText = 'BULK PUBLISH EPISODES';
        updateBulkPreview();
    }
    else {
        if (singleBtn)
            singleBtn.classList.add('active');
        if (bulkBtn)
            bulkBtn.classList.remove('active');
        if (bulkGroup)
            bulkGroup.style.display = 'none';
        if (singleGroup)
            singleGroup.style.display = 'block';
        if (epLabel)
            epLabel.innerText = 'Episode Number';
        if (submitBtn)
            submitBtn.innerText = 'PUBLISH EPISODE';
    }
}


export function parseBulkLinks(rawText) {
    if (!rawText)
        return [];
    const lines = rawText.split(/\r?\n/);
    const urls = [];
    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed)
            continue;
        const match = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
        if (match && isSafeUrl(match[0], false)) {
            urls.push(match[0]);
        }
    }
    return urls;
}


export function updateBulkPreview() {
    const box = document.getElementById('bulkPreviewStatus');
    const raw = document.getElementById('upBulkUrls')?.value || '';
    if (!box)
        return;
    const urls = parseBulkLinks(raw);
    const seasonNum = parseInt(document.getElementById('upSeasonNum')?.value) || 1;
    const startEp = parseInt(document.getElementById('upEpNum')?.value) || 1;
    if (urls.length === 0) {
        box.className = 'bulk-preview-box';
        box.innerText = `0 valid links detected (Max ${state.MAX_BULK_PER_SESSION} per batch)`;
        return;
    }
    const endEp = startEp + urls.length - 1;
    if (urls.length > state.MAX_BULK_PER_SESSION) {
        box.className = 'bulk-preview-box limit-warn';
        box.innerHTML = `[!] <strong>${urls.length} links detected</strong> — Limit is <strong>${state.MAX_BULK_PER_SESSION} episodes per batch</strong>.`;
    }
    else {
        box.className = 'bulk-preview-box';
        box.innerHTML = `READY • <strong>${urls.length} Episode${urls.length > 1 ? 's' : ''}</strong> (Season ${seasonNum} • EP ${startEp} to EP ${endEp})`;
    }
}


export function startEditEpisode(animeId, seasonNumber, epNumber) {
    const item = state.animeDatabase.find(a => a.id === animeId);
    if (!item || !item.episodes)
        return;
    const targetEp = item.episodes.find(e => (e.season || 1) === seasonNumber && e.ep === epNumber);
    if (!targetEp)
        return;
    const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);
    state.editingAnimeId = null;
    state.editingEpisodeRef = { animeId, season: seasonNumber, ep: epNumber, isMovie };
    document.getElementById('uploadModeTabs').style.display = 'none';
    document.getElementById('titleInputGroup').style.display = 'none';
    document.getElementById('posterInputGroup').style.display = 'none';
    document.getElementById('genreInputGroup').style.display = 'none';
    document.getElementById('contentTypeGroup').style.display = 'none';
    document.getElementById('bulkUrlInputGroup').style.display = 'none';
    document.getElementById('seasonEpRow').style.display = isMovie ? 'none' : 'grid';
    document.getElementById('streamUrlInputGroup').style.display = 'block';
    document.getElementById('epNumLabel').innerText = 'Episode Number';
    document.getElementById('streamUrlLabel').innerText = isMovie ? 'Movie Stream URL' : 'Stream / Direct Video URL';
    document.getElementById('upSeasonNum').value = targetEp.season || 1;
    document.getElementById('upEpNum').value = targetEp.ep;
    document.getElementById('upStreamUrl').value = targetEp.stream_url || '';
    const submitBtn = document.getElementById('submitContentBtn');
    submitBtn.innerText = isMovie ? 'SAVE MOVIE LINK' : `SAVE S${seasonNumber} EP ${epNumber}`;
    submitBtn.style.background = '#10b981';
    document.getElementById('cancelEditBtn').style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
}


export async function submitNewContent() {
    if (!isAuthorizedOwnerDevice()) {
        showToast("Owner login required", true);
        return;
    }
    if (state.editingAnimeId) {
        const updatedTitle = document.getElementById('upTitle').value.trim();
        const updatedPoster = document.getElementById('upPoster').value.trim();
        const updatedGenre = document.getElementById('upGenre').value.trim();
        if (!updatedTitle) {
            showToast("Title cannot be empty!", true);
            return;
        }
        try {
            await db.collection("animes").doc(state.editingAnimeId).update({
                title: updatedTitle,
                poster: updatedPoster,
                genre: updatedGenre,
                contentType: state.selectedContentType,
                isMovie: state.selectedContentType === 'MOVIE',
                movieTagColor: state.selectedMovieColor
            });
            showToast(`Updated "${updatedTitle}" successfully`);
            resetFormState();
        }
        catch (error) {
            showToast("Update failed: " + error.message, true);
        }
        return;
    }
    if (state.editingEpisodeRef) {
        const { animeId, season: oldSeason, ep: oldEp, isMovie } = state.editingEpisodeRef;
        const newSeason = isMovie ? 1 : (parseInt(document.getElementById('upSeasonNum').value) || 1);
        const newEp = isMovie ? 1 : (parseInt(document.getElementById('upEpNum').value) || 1);
        const newStreamUrl = document.getElementById('upStreamUrl').value.trim();
        if (!newStreamUrl) {
            showToast("Stream URL cannot be empty!", true);
            return;
        }
        const item = state.animeDatabase.find(a => a.id === animeId);
        if (!item)
            return;
        try {
            let updatedEpisodes = [...(item.episodes || [])];
            const targetIdx = updatedEpisodes.findIndex(e => (e.season || 1) === oldSeason && e.ep === oldEp);
            if (targetIdx > -1) {
                const existingEp = updatedEpisodes[targetIdx];
                updatedEpisodes[targetIdx] = {
                    ...existingEp,
                    season: newSeason,
                    ep: newEp,
                    title: isMovie ? 'Full Movie' : `Season ${newSeason} EP ${newEp}`,
                    stream_url: newStreamUrl
                };
                updatedEpisodes.sort((a, b) => ((a.season || 1) - (b.season || 1)) || (a.ep - b.ep));
                await db.collection("animes").doc(animeId).update({ episodes: updatedEpisodes });
                showToast(isMovie ? 'Updated Movie Stream Link' : `Updated S${newSeason} EP ${newEp}`);
                resetFormState();
            }
        }
        catch (error) {
            showToast("Update failed: " + error.message, true);
        }
        return;
    }
    const dropdown = document.getElementById('animeSelectDropdown');
    const selectedAnimeId = dropdown.value;
    const nowTimestamp = Date.now();
    if (state.selectedContentType === 'MOVIE') {
        const streamUrl = document.getElementById('upStreamUrl').value.trim();
        if (!streamUrl) {
            showToast("Movie Stream URL is required!", true);
            return;
        }
        const movieEpObj = {
            season: 1,
            ep: 1,
            title: 'Full Movie',
            stream_url: streamUrl,
            isNew: false,
            addedAt: nowTimestamp
        };
        try {
            if (selectedAnimeId === 'NEW') {
                const title = document.getElementById('upTitle').value.trim();
                const poster = document.getElementById('upPoster').value.trim() || 'https://via.placeholder.com/300x450/12151e/00f2fe?text=' + encodeURIComponent(title);
                const genre = document.getElementById('upGenre').value.trim() || 'Tamil Dubbed Movie';
                if (!title) {
                    showToast("Movie Title is required!", true);
                    return;
                }
                const docRef = await db.collection("animes").add({
                    title,
                    poster,
                    genre,
                    contentType: 'MOVIE',
                    isMovie: true,
                    movieTagColor: state.selectedMovieColor,
                    episodes: [movieEpObj]
                });
                showToast(`Movie "${title}" Published`);
                document.getElementById('upStreamUrl').value = '';
                dropdown.value = docRef.id;
                handleAnimeDropdownChange();
                filterOwnerAnimeList();
            }
            else {
                await db.collection("animes").doc(selectedAnimeId).update({
                    contentType: 'MOVIE',
                    isMovie: true,
                    episodes: [movieEpObj]
                });
                showToast(`Movie Stream Updated`);
                document.getElementById('upStreamUrl').value = '';
            }
        }
        catch (error) {
            showToast("Movie save failed: " + error.message, true);
        }
        return;
    }
    const seasonNum = parseInt(document.getElementById('upSeasonNum').value) || 1;
    const startEpNum = parseInt(document.getElementById('upEpNum').value) || 1;
    if (state.currentUploadMode === 'BULK') {
        const rawBulk = document.getElementById('upBulkUrls').value;
        const urls = parseBulkLinks(rawBulk);
        if (urls.length === 0) {
            showToast("Paste at least 1 valid stream link!", true);
            return;
        }
        if (urls.length > state.MAX_BULK_PER_SESSION) {
            showToast(`Max ${state.MAX_BULK_PER_SESSION} episodes per batch!`, true);
            return;
        }
        const newBatchEpisodes = urls.map((url, index) => {
            const epNumber = startEpNum + index;
            return {
                season: seasonNum,
                ep: epNumber,
                title: `Season ${seasonNum} EP ${epNumber}`,
                stream_url: url,
                isNew: true,
                addedAt: nowTimestamp
            };
        });
        try {
            if (selectedAnimeId === 'NEW') {
                const title = document.getElementById('upTitle').value.trim();
                const poster = document.getElementById('upPoster').value.trim() || 'https://via.placeholder.com/300x450/12151e/00f2fe?text=' + encodeURIComponent(title);
                const genre = document.getElementById('upGenre').value.trim() || 'Tamil Dubbed';
                if (!title) {
                    showToast("Title is required!", true);
                    return;
                }
                const docRef = await db.collection("animes").add({
                    title,
                    poster,
                    genre,
                    contentType: 'SERIES',
                    isMovie: false,
                    movieTagColor: state.selectedMovieColor,
                    episodes: newBatchEpisodes
                });
                showToast(`"${title}" Created (${newBatchEpisodes.length} Episodes)`);
                document.getElementById('upBulkUrls').value = '';
                dropdown.value = docRef.id;
                handleAnimeDropdownChange();
                filterOwnerAnimeList();
            }
            else {
                let item = state.animeDatabase.find(a => a.id === selectedAnimeId);
                if (!item)
                    return;
                let updatedEpisodes = (item.episodes || []).map(ep => ({ ...ep, isNew: false }));
                newBatchEpisodes.forEach((newEp) => {
                    const existingIdx = updatedEpisodes.findIndex(e => (e.season || 1) === newEp.season && e.ep === newEp.ep);
                    if (existingIdx > -1) {
                        updatedEpisodes[existingIdx] = newEp;
                    }
                    else {
                        updatedEpisodes.push(newEp);
                    }
                });
                updatedEpisodes.sort((a, b) => ((a.season || 1) - (b.season || 1)) || (a.ep - b.ep));
                await db.collection("animes").doc(selectedAnimeId).update({ episodes: updatedEpisodes });
                showToast(`Published ${newBatchEpisodes.length} NEW Episodes (EP ${startEpNum}–${startEpNum + newBatchEpisodes.length - 1})`);
                document.getElementById('upBulkUrls').value = '';
                document.getElementById('upEpNum').value = startEpNum + newBatchEpisodes.length;
                updateBulkPreview();
            }
        }
        catch (error) {
            showToast("Bulk save failed: " + error.message, true);
        }
        return;
    }
    const streamUrl = document.getElementById('upStreamUrl').value.trim();
    if (!streamUrl) {
        showToast("Stream URL is required!", true);
        return;
    }
    const singleNewEp = {
        season: seasonNum,
        ep: startEpNum,
        title: `Season ${seasonNum} EP ${startEpNum}`,
        stream_url: streamUrl,
        isNew: true,
        addedAt: nowTimestamp
    };
    try {
        if (selectedAnimeId === 'NEW') {
            const title = document.getElementById('upTitle').value.trim();
            const poster = document.getElementById('upPoster').value.trim() || 'https://via.placeholder.com/300x450/12151e/00f2fe?text=' + encodeURIComponent(title);
            const genre = document.getElementById('upGenre').value.trim() || 'Tamil Dubbed';
            if (!title) {
                showToast("Title is required!", true);
                return;
            }
            const docRef = await db.collection("animes").add({
                title,
                poster,
                genre,
                contentType: 'SERIES',
                isMovie: false,
                movieTagColor: state.selectedMovieColor,
                episodes: [singleNewEp]
            });
            showToast(`"${title}" Created`);
            dropdown.value = docRef.id;
            handleAnimeDropdownChange();
            filterOwnerAnimeList();
        }
        else {
            let item = state.animeDatabase.find(a => a.id === selectedAnimeId);
            if (!item)
                return;
            let updatedEpisodes = (item.episodes || []).map(ep => ({ ...ep, isNew: false }));
            const epIdx = updatedEpisodes.findIndex(e => (e.season || 1) === seasonNum && e.ep === startEpNum);
            if (epIdx > -1) {
                updatedEpisodes[epIdx] = singleNewEp;
            }
            else {
                updatedEpisodes.push(singleNewEp);
                updatedEpisodes.sort((a, b) => ((a.season || 1) - (b.season || 1)) || (a.ep - b.ep));
            }
            await db.collection("animes").doc(selectedAnimeId).update({ episodes: updatedEpisodes });
            showToast(`Added Season ${seasonNum} EP ${startEpNum} with NEW tag`);
        }
        document.getElementById('upStreamUrl').value = '';
        document.getElementById('upEpNum').value = startEpNum + 1;
    }
    catch (error) {
        showToast("Cloud save failed: " + error.message, true);
    }
}


export async function clearNewBadgesForAnime(animeId) {
    if (!isAuthorizedOwnerDevice())
        return;
    const item = state.animeDatabase.find(a => a.id === animeId);
    if (!item || !item.episodes)
        return;
    const cleaned = item.episodes.map(ep => ({ ...ep, isNew: false }));
    try {
        await db.collection("animes").doc(animeId).update({ episodes: cleaned });
        showToast("Cleared NEW badges");
    }
    catch (e) {
        showToast("Error: " + e.message, true);
    }
}


export async function removeSingleEpisode(animeId, seasonNumber, epNumber) {
    if (!isAuthorizedOwnerDevice())
        return;
    if (!confirm(`Are you sure you want to delete Season ${seasonNumber} Episode ${epNumber}?`))
        return;
    const item = state.animeDatabase.find(a => a.id === animeId);
    if (!item || !item.episodes)
        return;
    const filtered = item.episodes.filter(e => !((e.season || 1) === seasonNumber && e.ep === epNumber));
    try {
        await db.collection("animes").doc(animeId).update({ episodes: filtered });
        showToast(`Season ${seasonNumber} EP ${epNumber} deleted`, true);
    }
    catch (error) {
        showToast("Delete error: " + error.message, true);
    }
}
