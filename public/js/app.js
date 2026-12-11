// ES Module application entry point. Firebase Compat scripts must load before this module.
import { db, auth } from './core/firebase.js';
import { state } from './core/state.js';
import { escapeHtml, isSafeUrl, getSafePosterUrl, isAuthorizedOwnerDevice, isEpisodeNew, normalizeAnimeKey, getSeasonEpisodeRangeLabels, resolveBotTargetUrl, showToast } from './core/utils.js';
import { handleSecretLogoTap, openAuthModal, verifyOwner, openFullStudioPage, closeFullStudioUI, closeAllModalsUI, closeAllModals } from './admin/authentication.js';
import { saveAlertsCache, loadCachedAlerts, openOwnerMessagesTab, closeOwnerMessagesTab, markSingleMessageRead, deleteSingleMessage, jumpToKeywordFromAlert, renderOwnerMessagesUI } from './admin/owner-messages.js';
import { isKeywordLinkStale, syncStaleLinkAlerts, initAlertsRealtimeSync, persistAlertsToCloud, reportBrokenBotLink } from './admin/link-alerts.js';
import { loadCachedKeywords, initKeywordsRealtimeSync, populateAnimeTitleDatalist, saveAnimeKeywordEntry, editKeywordEntry, deleteKeywordEntry, clearKeywordEditor, renderKeywordsList } from './admin/keyword-manager.js';
import { setContentType, pickMovieColor, filterOwnerAnimeList, populateAnimeDropdown, handleAnimeDropdownChange, startEditAnime, resetFormState, renderManageList, removeAnime } from './admin/anime-manager.js';
import { setUploadMode, parseBulkLinks, updateBulkPreview, startEditEpisode, submitNewContent, clearNewBadgesForAnime, removeSingleEpisode } from './admin/episode-manager.js';
import { isInsideStudio, togglePlayerMenu, closePlayerMenu, setBufferingVisible, cyclePlaybackSpeed, toggleVideoFit, toggleScreenLock, openExternalAudioFallback, renderPlayerRecommendations, cancelAutoNext, playNextNow, triggerAutoNextCountdown, closePlayerViewUI, closePlayerView, mountStream, toggleFullScreen, enableCinemaMode } from './user/player.js';
import { renderSeasonView, updatePlayerUIForSeason, changeEpisode } from './user/episodes.js';
import { activatePlayer } from './user/anime-details.js';
import { getAllAnimeHistory, getAnimeProgress, saveAnimeProgress, clearAnimeProgress, renderContinueWatching } from './user/continue-watching.js';
import { loadInstantCache, initRealtimeSync, getCardBadgeLabel, renderAnimeGrid } from './user/home.js';
import { handleSearch } from './user/search.js';
import { selectGenreFilter, applyCatalogFilters } from './user/filters.js';
import { pushViewState, handleUiBack } from './user/navigation.js';
import { updateBotDownloadButtons } from './user/downloads.js';

Object.assign(window, { db, auth, ...state, escapeHtml, isSafeUrl, getSafePosterUrl, isAuthorizedOwnerDevice, handleSecretLogoTap, isInsideStudio, togglePlayerMenu, closePlayerMenu, isEpisodeNew, isKeywordLinkStale, saveAlertsCache, loadCachedAlerts, syncStaleLinkAlerts, initAlertsRealtimeSync, persistAlertsToCloud, reportBrokenBotLink, openOwnerMessagesTab, closeOwnerMessagesTab, markSingleMessageRead, deleteSingleMessage, jumpToKeywordFromAlert, renderOwnerMessagesUI, normalizeAnimeKey, getSeasonEpisodeRangeLabels, loadCachedKeywords, initKeywordsRealtimeSync, populateAnimeTitleDatalist, resolveBotTargetUrl, updateBotDownloadButtons, saveAnimeKeywordEntry, editKeywordEntry, deleteKeywordEntry, clearKeywordEditor, renderKeywordsList, setBufferingVisible, cyclePlaybackSpeed, toggleVideoFit, toggleScreenLock, openExternalAudioFallback, getAllAnimeHistory, getAnimeProgress, saveAnimeProgress, clearAnimeProgress, renderContinueWatching, loadInstantCache, initRealtimeSync, showToast, selectGenreFilter, handleSearch, applyCatalogFilters, getCardBadgeLabel, renderAnimeGrid, renderPlayerRecommendations, pushViewState, handleUiBack, cancelAutoNext, playNextNow, triggerAutoNextCountdown, activatePlayer, renderSeasonView, updatePlayerUIForSeason, closePlayerViewUI, closePlayerView, changeEpisode, mountStream, toggleFullScreen, enableCinemaMode, setContentType, pickMovieColor, openAuthModal, verifyOwner, openFullStudioPage, closeFullStudioUI, closeAllModalsUI, closeAllModals, setUploadMode, parseBulkLinks, updateBulkPreview, filterOwnerAnimeList, populateAnimeDropdown, handleAnimeDropdownChange, startEditAnime, startEditEpisode, resetFormState, submitNewContent, clearNewBadgesForAnime, renderManageList, removeSingleEpisode, removeAnime });
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('dragstart', (e) => e.preventDefault());
document.addEventListener('selectstart', (e) => {
    if (isInsideStudio(e.target))
        e.preventDefault();
});
document.addEventListener('copy', (e) => {
    if (isInsideStudio(e.target))
        e.preventDefault();
});
document.addEventListener('cut', (e) => {
    if (isInsideStudio(e.target))
        e.preventDefault();
});
document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && ['s', 'u', 'p'].includes(e.key.toLowerCase())) {
        e.preventDefault();
    }
});
// Close Three-Dot Player Menu when touching/clicking anywhere outside (including video screen)
['pointerdown', 'touchstart', 'click'].forEach((evtName) => {
    document.addEventListener(evtName, (e) => {
        const menu = document.getElementById('playerOptionsMenu');
        const btn = document.getElementById('playerMoreBtn');
        if (menu && menu.classList.contains('open')) {
            if (!menu.contains(e.target) && e.target !== btn && (!btn || !btn.contains(e.target))) {
                menu.classList.remove('open');
            }
        }
    }, true);
});
auth.onAuthStateChanged((user) => {
    initAlertsRealtimeSync(user);
});
window.addEventListener('popstate', () => {
    const authModal = document.getElementById('authModal');
    const studioPage = document.getElementById('masterStudioPage');
    const playerBox = document.getElementById('playerBox');
    if (authModal && authModal.style.display === 'flex') {
        closeAllModalsUI();
        return;
    }
    if (studioPage && studioPage.style.display === 'flex') {
        closeFullStudioUI();
        return;
    }
    if (playerBox && playerBox.style.display === 'block') {
        closePlayerViewUI();
    }
});
loadCachedAlerts();
loadCachedKeywords();
loadInstantCache();
initRealtimeSync();
initKeywordsRealtimeSync();
