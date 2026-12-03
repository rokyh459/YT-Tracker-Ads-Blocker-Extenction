// === Bootstrap: Initial calls, intervals, observers, event listeners ===

(async () => {
    // Wait for full state to load from storage
    await initState();

    // Initial Run
    applyShortsBlockerState();
    applyDislikeCountState();
    applyOpacityState();
    if (typeof applyHideSuggestionsState === 'function') applyHideSuggestionsState();
    if (typeof applyFocusModeState === 'function') applyFocusModeState();
    injectStatsUI();
    setupFullscreenAutoHide();
    if (typeof setupSmartFullscreen === 'function') setupSmartFullscreen();
    if (typeof window.initShortcuts === 'function') window.initShortcuts();

    // Intervals
    const trackingInterval = setInterval(() => {
        try {
            if (window.yttContextInvalidated) {
                clearInterval(trackingInterval);
                return;
            }
            updateStats();
            checkBreakReminder();
            if (typeof checkBackupReminder === 'function') checkBackupReminder();
        } catch (e) {
            if (e.message.includes('context invalidated')) {
                window.yttContextInvalidated = true;
                clearInterval(trackingInterval);
            }
        }
    }, 1000);

    // Throttle MutationObserver calls to applyDislikeCountState
    let dislikeMutationTimer = null;
    // YouTube changes the DOM many times between two frames; the checks
    // below scan the whole page, so they run once per frame, just before it
    // paints (nothing shows any earlier than it would have).
    let frameQueued = false;
    const onFrame = () => {
        frameQueued = false;
        if (shortsBlockerSettings.enabled) blockShorts();
        // Ensure UI is re-injected if YouTube's SPA wipes it
        injectStatsUI();
        if (typeof applyFloatingPlayerState === 'function') applyFloatingPlayerState();
    };
    const observer = new MutationObserver(() => {
        if (!frameQueued) {
            frameQueued = true;
            // Background tabs get no frames: there, right after this batch.
            if (document.hidden) setTimeout(onFrame, 0);
            else requestAnimationFrame(onFrame);
        }

        // Throttle dislike checks: at most once every 100ms from mutations
        if (!dislikeMutationTimer) {
            dislikeMutationTimer = setTimeout(() => {
                dislikeMutationTimer = null;
                applyDislikeCountState();
            }, 100);
        }
    });

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true
    });

    // Handle YouTube's custom navigation events
    window.addEventListener('yt-navigate-start', () => {
        // Final sync: use cached values, YouTube may have already reset the video element
        updateStats(lastVideoId, true);
        // Clear dislike state for the upcoming video
        if (typeof resetDislikeState === 'function') resetDislikeState();
        // Drop focus mode as soon as we leave a watch page, rather than waiting
        // for yt-navigate-finish — otherwise the feed renders for a beat with
        // the masthead still hidden.
        if (typeof applyFocusModeState === 'function') applyFocusModeState();
    });

    window.addEventListener('yt-page-data-updated', () => {
        applyShortsBlockerState();
        applyDislikeCountState();
        applyOpacityState();
        if (typeof applyHideSuggestionsState === 'function') applyHideSuggestionsState();
        if (typeof applyFocusModeState === 'function') applyFocusModeState();
        injectStatsUI();
        if (typeof applyFloatingPlayerState === 'function') applyFloatingPlayerState();
    });
    window.addEventListener('yt-navigate-finish', () => {
        applyShortsBlockerState();
        applyDislikeCountState();
        applyOpacityState();
        if (typeof applyHideSuggestionsState === 'function') applyHideSuggestionsState();
        if (typeof applyFocusModeState === 'function') applyFocusModeState();
        injectStatsUI();
        if (typeof applyFloatingPlayerState === 'function') applyFloatingPlayerState();
    });
    window.addEventListener('popstate', () => {
        if (shortsBlockerSettings.enabled) blockShorts();
    });

    // Handle tab closure and backgrounding
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            updateStats(undefined, true);
        }
    });

    window.addEventListener('beforeunload', () => {
        updateStats(undefined, true);
    });
})();
