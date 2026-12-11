import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { getSeasonEpisodeRangeLabels, normalizeAnimeKey, resolveBotTargetUrl } from '../core/utils.js';

// downloads feature module.

export function updateBotDownloadButtons(animeId, seasonNum = 1) {
    const batchBtn = document.getElementById('batchDownloadBtn');
    const newBtn = document.getElementById('newEpDownloadBtn');
    const batchRangeEl = document.getElementById('batchRangeBadge');
    const newRangeEl = document.getElementById('newRangeBadge');
    if (!batchBtn || !newBtn)
        return;
    const item = state.animeDatabase.find(a => a.id === animeId);
    const slug = normalizeAnimeKey(item ? item.title : 'anime');
    const sNum = seasonNum || 1;
    const lookupKey = `${slug}_s${sNum}`;
    const entry = state.botKeywordsMap[lookupKey] ||
        Object.values(state.botKeywordsMap).find(v => v && normalizeAnimeKey(v.animeTitle) === slug && Number(v.season || 1) === Number(sNum)) ||
        {};
    const batchRaw = entry.batch || `${slug}_s${sNum}_batch`;
    const newRaw = entry.newEp || `${slug}_s${sNum}_new`;
    batchBtn.href = resolveBotTargetUrl(batchRaw, `${slug}_s${sNum}_batch`);
    newBtn.href = resolveBotTargetUrl(newRaw, `${slug}_s${sNum}_new`);
    const ranges = getSeasonEpisodeRangeLabels(item, sNum);
    if (batchRangeEl)
        batchRangeEl.innerText = ranges.batchRange;
    if (newRangeEl)
        newRangeEl.innerText = ranges.newRange;
}
