import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { escapeHtml, getSafePosterUrl, isSafeUrl, showToast } from '../core/utils.js';
import { activatePlayer } from './anime-details.js';
import { renderSeasonView } from './episodes.js';
import { clearAnimeProgress, renderContinueWatching, saveAnimeProgress } from './continue-watching.js';
import { handleUiBack } from './navigation.js';

// player feature module.

// Anti-Save / Long-Press Security (Extra Lock Inside Owner Studio)
export function isInsideStudio(target) {
    const studio = document.getElementById('masterStudioPage');
    return Boolean(studio && studio.style.display !== 'none' && target && studio.contains(target));
}


export function togglePlayerMenu(e) {
    if (e)
        e.stopPropagation();
    const menu = document.getElementById('playerOptionsMenu');
    if (menu)
        menu.classList.toggle('open');
}


export function closePlayerMenu() {
    const menu = document.getElementById('playerOptionsMenu');
    if (menu)
        menu.classList.remove('open');
}


// ================= VIEWER CONTROLS (INSIDE THREE-DOT MENU) =================
export function setBufferingVisible(visible) {
    const loader = document.getElementById('videoLoader');
    const mediaHost = document.getElementById('mediaHost');
    if (loader)
        loader.style.display = visible ? 'flex' : 'none';
    if (mediaHost)
        mediaHost.classList.toggle('is-loading', visible);
}


export function cyclePlaybackSpeed() {
    state.currentSpeedIdx = (state.currentSpeedIdx + 1) % state.PLAYBACK_SPEEDS.length;
    const speed = state.PLAYBACK_SPEEDS[state.currentSpeedIdx];
    const vid = document.getElementById('directVideo');
    if (vid)
        vid.playbackRate = speed;
    const speedVal = document.getElementById('speedValText');
    if (speedVal)
        speedVal.innerText = `${speed}x`;
    showToast(`Playback Speed: ${speed}x`);
}


export function toggleVideoFit() {
    state.isFitScreen = !state.isFitScreen;
    const vid = document.getElementById('directVideo');
    const fitVal = document.getElementById('fitValText');
    if (vid) {
        if (state.isFitScreen)
            vid.classList.add('fit-cover');
        else
            vid.classList.remove('fit-cover');
    }
    if (fitVal)
        fitVal.innerText = state.isFitScreen ? 'Fit Full' : 'Original';
    showToast(state.isFitScreen ? 'Screen: Fit Full Screen' : 'Screen: Original Ratio');
}


export function toggleScreenLock() {
    closePlayerMenu();
    state.isScreenLocked = !state.isScreenLocked;
    const shield = document.getElementById('screenLockShield');
    const overlayBar = document.getElementById('videoOverlayBar');
    const lockVal = document.getElementById('lockValText');
    const vid = document.getElementById('directVideo');
    if (shield)
        shield.style.display = state.isScreenLocked ? 'flex' : 'none';
    if (overlayBar)
        overlayBar.style.display = state.isScreenLocked ? 'none' : 'flex';
    if (lockVal)
        lockVal.innerText = state.isScreenLocked ? 'On' : 'Off';
    if (vid)
        vid.controls = !state.isScreenLocked;
    showToast(state.isScreenLocked ? 'Screen Locked' : 'Screen Unlocked');
}


export function openExternalAudioFallback() {
    closePlayerMenu();
    if (!state.currentRawStreamUrl || !isSafeUrl(state.currentRawStreamUrl, true)) {
        showToast("No valid stream URL active", true);
        return;
    }
    const directUrl = state.currentRawStreamUrl.includes('/watch/')
        ? state.currentRawStreamUrl.replace('/watch/', '/')
        : state.currentRawStreamUrl;
    if (/Android/i.test(navigator.userAgent)) {
        const noProto = directUrl.replace(/^https?:\/\//, '');
        window.location.href = `intent://${noProto}#Intent;type=video/*;end`;
    }
    else {
        window.open(directUrl, '_blank', 'noopener,noreferrer');
    }
    showToast("Opening external audio stream...");
}


export function renderPlayerRecommendations(currentId, isMovieContext) {
    const section = document.getElementById('playerRecSection');
    const row = document.getElementById('playerRecRow');
    if (!section || !row)
        return;
    const others = state.animeDatabase.filter(a => a.id !== currentId);
    if (!isMovieContext || others.length === 0) {
        section.style.display = 'none';
        row.innerHTML = '';
        return;
    }
    const sorted = [...others].sort((a, b) => {
        const aM = (a.contentType === 'MOVIE' || a.isMovie) ? 1 : 0;
        const bM = (b.contentType === 'MOVIE' || b.isMovie) ? 1 : 0;
        return bM - aM;
    }).slice(0, 8);
    section.style.display = 'block';
    row.innerHTML = '';
    sorted.forEach(item => {
        const isM = (item.contentType === 'MOVIE' || item.isMovie === true);
        const mColor = /^#[0-9a-fA-F]{3,8}$/.test(item.movieTagColor || '') ? item.movieTagColor : '#f59e0b';
        const badgeHtml = isM
            ? `<span class="player-rec-badge" style="color: ${mColor}; border-color: ${mColor};">MOVIE</span>`
            : `<span class="player-rec-badge" style="color: var(--accent); border-color: var(--accent);">SERIES</span>`;
        const posterSrc = getSafePosterUrl(item.poster, item.title || "Poster");
        const card = document.createElement('div');
        card.className = 'player-rec-card';
        card.innerHTML = `
      <div class="player-rec-poster">
        ${badgeHtml}
        <img src="${escapeHtml(posterSrc)}" alt="${escapeHtml(item.title)}" loading="lazy" draggable="false">
      </div>
      <div class="player-rec-title">${escapeHtml(item.title)}</div>
    `;
        card.onclick = () => activatePlayer(item.id);
        row.appendChild(card);
    });
}


// ================= PLAYER, STREAMING & AUTO-NEXT BINGE MODE =================
export function cancelAutoNext() {
    clearInterval(state.autoNextInterval);
    state.autoNextInterval = null;
    state.pendingNextAction = null;
    const overlay = document.getElementById('autoNextOverlay');
    if (overlay)
        overlay.style.display = 'none';
}


export function playNextNow() {
    const action = state.pendingNextAction;
    cancelAutoNext();
    if (typeof action === 'function')
        action();
}


export function triggerAutoNextCountdown() {
    const item = state.animeDatabase.find(a => a.id === state.currentAnimeId);
    if (!item || !item.episodes)
        return;
    const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);
    if (isMovie)
        return;
    const allEps = item.episodes;
    const seasonEps = allEps.filter(e => (e.season || 1) === state.currentSeason);
    const nextIdx = state.currentEpIndex + 1;
    let nextLabel = '';
    let nextFn = null;
    if (nextIdx < seasonEps.length) {
        const nextEp = seasonEps[nextIdx];
        nextLabel = `Season ${state.currentSeason} EP ${nextEp.ep}`;
        nextFn = () => {
            state.currentEpIndex = nextIdx;
            state.resumeTimestamp = 0;
            renderSeasonView(item, state.currentSeason, nextIdx);
        };
    }
    else {
        const availableSeasons = [...new Set(allEps.map(e => e.season || 1))].sort((a, b) => a - b);
        const nextSeasonNum = availableSeasons.find(s => s > state.currentSeason);
        if (nextSeasonNum) {
            nextLabel = `Season ${nextSeasonNum} EP 1`;
            nextFn = () => {
                state.resumeTimestamp = 0;
                renderSeasonView(item, nextSeasonNum, 0);
            };
        }
    }
    if (!nextFn)
        return;
    cancelAutoNext();
    state.pendingNextAction = nextFn;
    const overlay = document.getElementById('autoNextOverlay');
    const titleEl = document.getElementById('autoNextTitle');
    const countEl = document.getElementById('autoNextCountdown');
    if (!overlay || !titleEl || !countEl)
        return;
    let secondsLeft = 3;
    titleEl.innerText = nextLabel;
    countEl.innerText = `Playing in ${secondsLeft}s...`;
    overlay.style.display = 'flex';
    state.autoNextInterval = setInterval(() => {
        secondsLeft--;
        if (secondsLeft <= 0) {
            playNextNow();
        }
        else {
            countEl.innerText = `Playing in ${secondsLeft}s...`;
        }
    }, 1000);
}


export function closePlayerViewUI() {
    cancelAutoNext();
    closePlayerMenu();
    setBufferingVisible(false);
    if (state.isScreenLocked)
        toggleScreenLock();
    const playerBox = document.getElementById('playerBox');
    const mediaHost = document.getElementById('mediaHost');
    if (mediaHost) {
        const vid = mediaHost.querySelector('video');
        if (vid) {
            vid.pause();
            vid.removeAttribute('src');
            vid.load();
        }
        mediaHost.innerHTML = '';
    }
    if (playerBox)
        playerBox.style.display = 'none';
    document.body.classList.remove('player-active');
    document.getElementById('mainBrowseView').style.display = 'block';
    renderContinueWatching();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}


export function closePlayerView() {
    handleUiBack();
}


export function mountStream(ep, isMovieMode = false) {
    if (!ep)
        return;
    cancelAutoNext();
    setBufferingVisible(true);
    const labelPrefix = isMovieMode ? 'Full Movie' : (ep.title || 'Episode ' + ep.ep);
    const currentEpTitle = document.getElementById('currentEpTitle');
    if (currentEpTitle) {
        currentEpTitle.innerText = `${labelPrefix} 鈥� Loading Stream...`;
    }
    const mediaHost = document.getElementById('mediaHost');
    if (!mediaHost)
        return;
    const oldVid = mediaHost.querySelector('video');
    if (oldVid) {
        oldVid.pause();
        oldVid.removeAttribute('src');
        oldVid.load();
    }
    mediaHost.innerHTML = '';
    let streamUrl = ep.stream_url ? ep.stream_url.trim() : '';
    state.currentRawStreamUrl = streamUrl;
    if (!streamUrl || !isSafeUrl(streamUrl, true)) {
        setBufferingVisible(false);
        mediaHost.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-muted);font-size:0.85rem;padding:20px;">Stream link missing or invalid!</div>';
        return;
    }
    let directVideoUrl = streamUrl.includes('/watch/') ? streamUrl.replace('/watch/', '/') : streamUrl;
    const video = document.createElement('video');
    video.id = 'directVideo';
    video.controls = !state.isScreenLocked;
    video.controlsList = 'nodownload nofullscreen';
    video.disablePictureInPicture = true;
    video.autoplay = true;
    video.preload = 'metadata';
    video.playsInline = true;
    video.muted = false;
    video.defaultMuted = false;
    video.volume = 1.0;
    video.setAttribute('autoplay', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', 'true');
    video.style.width = '100%';
    video.style.height = '100%';
    video.style.background = '#000';
    if (state.isFitScreen)
        video.classList.add('fit-cover');
    video.src = directVideoUrl;
    video.playbackRate = state.PLAYBACK_SPEEDS[state.currentSpeedIdx];
    const enforceAudioUnmute = () => {
        video.muted = false;
        video.defaultMuted = false;
        if (video.volume === 0)
            video.volume = 1.0;
    };
    const triggerInstantPlay = () => {
        enforceAudioUnmute();
        const p = video.play();
        if (p !== undefined) {
            p.then(() => {
                enforceAudioUnmute();
            }).catch(() => {
                video.muted = true;
                video.play().then(() => {
                    enforceAudioUnmute();
                }).catch(() => { });
            });
        }
    };
    video.onwaiting = () => setBufferingVisible(true);
    video.onstalled = () => setBufferingVisible(true);
    video.oncanplay = () => {
        setBufferingVisible(false);
        enforceAudioUnmute();
    };
    video.onloadedmetadata = () => {
        enforceAudioUnmute();
        video.playbackRate = state.PLAYBACK_SPEEDS[state.currentSpeedIdx];
        if (state.resumeTimestamp > 0) {
            video.currentTime = state.resumeTimestamp;
            state.resumeTimestamp = 0;
        }
        triggerInstantPlay();
    };
    video.onplaying = () => {
        setBufferingVisible(false);
        enforceAudioUnmute();
        video.playbackRate = state.PLAYBACK_SPEEDS[state.currentSpeedIdx];
        if (currentEpTitle) {
            currentEpTitle.innerText = `${labelPrefix} 鈥� Now Streaming`;
        }
        setTimeout(() => {
            const noTracks = video.audioTracks && video.audioTracks.length === 0;
            const noMozAudio = typeof video.mozHasAudio !== 'undefined' && !video.mozHasAudio;
            const noWebkitBytes = typeof video.webkitAudioDecodedByteCount !== 'undefined' &&
                video.currentTime > 1.5 &&
                video.webkitAudioDecodedByteCount === 0;
            if (noTracks || noMozAudio || noWebkitBytes) {
                showToast("Unsupported audio codec 鈥� tap 鈰� 鈫� Fix Audio / External");
            }
        }, 2000);
    };
    video.ontimeupdate = () => {
        if (video.currentTime > 5 && (video.duration - video.currentTime > 5)) {
            saveAnimeProgress(state.currentAnimeId, state.currentSeason, state.currentEpIndex, ep.ep, video.currentTime, video.duration);
        }
    };
    video.onended = () => {
        setBufferingVisible(false);
        clearAnimeProgress(state.currentAnimeId);
        if (!isMovieMode)
            triggerAutoNextCountdown();
    };
    video.onerror = () => {
        setBufferingVisible(false);
        mediaHost.innerHTML = '';
        const frame = document.createElement('iframe');
        frame.src = streamUrl;
        frame.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture";
        frame.allowFullscreen = true;
        frame.style.width = '100%';
        frame.style.height = '100%';
        frame.style.border = 'none';
        mediaHost.appendChild(frame);
    };
    mediaHost.appendChild(video);
    triggerInstantPlay();
}


export function toggleFullScreen() {
    closePlayerMenu();
    const viewport = document.getElementById('viewport');
    const playerBox = document.getElementById('playerBox');
    if (!document.fullscreenElement && !document.webkitFullscreenElement && !playerBox.classList.contains('cinema-mode')) {
        if (viewport && viewport.requestFullscreen) {
            viewport.requestFullscreen().then(() => {
                if (screen.orientation && screen.orientation.lock) {
                    screen.orientation.lock('landscape').catch(() => { });
                }
            }).catch(() => enableCinemaMode(playerBox));
        }
        else if (viewport && viewport.webkitRequestFullscreen) {
            viewport.webkitRequestFullscreen();
        }
        else {
            enableCinemaMode(playerBox);
        }
    }
    else {
        if (document.exitFullscreen)
            document.exitFullscreen().catch(() => { });
        else if (document.webkitExitFullscreen)
            document.webkitExitFullscreen().catch(() => { });
        if (playerBox)
            playerBox.classList.remove('cinema-mode');
        if (screen.orientation && screen.orientation.unlock) {
            try {
                screen.orientation.unlock();
            }
            catch (e) { }
        }
    }
}


export function enableCinemaMode(box) {
    if (!box)
        return;
    box.classList.toggle('cinema-mode');
    if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => { });
    }
}
