import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { handleUiBack, pushViewState } from '../user/navigation.js';
import { isAuthorizedOwnerDevice, showToast } from '../core/utils.js';
import { closeOwnerMessagesTab, renderOwnerMessagesUI } from './owner-messages.js';
import { setUploadMode } from './episode-manager.js';
import { filterOwnerAnimeList, populateAnimeDropdown, renderManageList, resetFormState, setContentType } from './anime-manager.js';
import { populateAnimeTitleDatalist, renderKeywordsList } from './keyword-manager.js';

// authentication feature module.

export function handleSecretLogoTap() {
    state.logoTapCount++;
    clearTimeout(state.logoTapTimer);

    if (state.logoTapCount >= 5) {
        state.logoTapCount = 0;
        openAuthModal();
        return;
    }

    state.logoTapTimer = setTimeout(() => {
        state.logoTapCount = 0;
    }, 3000);
}


export function openAuthModal() {
    pushViewState('modal');
    const emailInput = document.getElementById('authEmail');
    const passInput = document.getElementById('authPassword');
    if (emailInput && auth.currentUser?.email) {
        emailInput.value = auth.currentUser.email;
    }
    if (passInput)
        passInput.value = '';
    document.getElementById('authError').style.display = 'none';
    document.getElementById('authModal').style.display = 'flex';
    setTimeout(() => {
        const target = emailInput && !emailInput.value.trim() ? emailInput : passInput;
        if (target)
            target.focus();
    }, 100);
}


export async function verifyOwner() {
    const emailInput = document.getElementById('authEmail');
    const passInput = document.getElementById('authPassword');
    const authError = document.getElementById('authError');
    const emailVal = emailInput ? emailInput.value.trim() : '';
    const passVal = passInput ? passInput.value : '';
    if (!emailVal || !passVal) {
        authError.innerText = "Please enter both email and password.";
        authError.style.display = 'block';
        return;
    }
    try {
        const cred = await auth.signInWithEmailAndPassword(emailVal, passVal);
        if (!cred.user) {
            authError.innerText = "Access Denied: Unauthorized Account";
            authError.style.display = 'block';
            return;
        }
        const tokenResult = await cred.user.getIdTokenResult();
        if (tokenResult.claims?.owner !== true) {
            await auth.signOut();
            authError.innerText =
                "Access Denied: Owner privilege required";
            authError.style.display = 'block';
            return;
        }
        state.failedAttempts = 0;
        document.getElementById('authModal').style.display = 'none';
        authError.style.display = 'none';
        openFullStudioPage();
        showToast("Access Granted: Owner Studio Unlocked");
    }
    catch (err) {
        state.failedAttempts++;
        authError.innerText = `Authentication failed (${state.failedAttempts}/3): ${err.message}`;
        authError.style.display = 'block';
        if (passInput)
            passInput.value = '';
        if (state.failedAttempts >= 3) {
            alert("Security Alert: Too many failed sign-in attempts!");
            handleUiBack();
            state.failedAttempts = 0;
        }
    }
}


export function openFullStudioPage() {
    if (!isAuthorizedOwnerDevice()) {
        openAuthModal();
        return;
    }
    pushViewState('studio');
    document.getElementById('mainBrowseView').style.display = 'none';
    document.getElementById('playerBox').style.display = 'none';
    document.body.classList.remove('player-active');
    const studioPage = document.getElementById('masterStudioPage');
    studioPage.style.display = 'flex';
    closeOwnerMessagesTab();
    setUploadMode('BULK');
    setContentType('SERIES');
    populateAnimeDropdown();
    filterOwnerAnimeList();
    renderKeywordsList();
    populateAnimeTitleDatalist();
    renderOwnerMessagesUI();
    renderManageList();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}


export async function closeFullStudioUI() {
    const studioPage = document.getElementById('masterStudioPage');
    if (studioPage)
        studioPage.style.display = 'none';
    closeOwnerMessagesTab();
    document.getElementById('mainBrowseView').style.display = 'block';
    resetFormState();
    try {
        await auth.signOut();
    }
    catch (e) { }
    window.scrollTo({ top: 0, behavior: 'smooth' });
}


export function closeAllModalsUI() {
    const authModal = document.getElementById('authModal');
    if (authModal)
        authModal.style.display = 'none';
}


export function closeAllModals() {
    handleUiBack();
}
