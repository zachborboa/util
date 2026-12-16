// Save every checkbox at once, so the stored choice always covers each chip listed.
async function saveShown(checkboxes) {
    const shown = {};
    for (const checkbox of checkboxes) {
        shown[checkbox.dataset.label] = checkbox.checked;
    }
    await chrome.storage.local.set({ [SHOWN_KEY]: shown });
}

async function renderGmailTriageChips() {
    const stored = await chrome.storage.local.get([CHIPS_KEY, SHOWN_KEY]);
    const chips = stored[CHIPS_KEY];
    if (chips === undefined) {
        document.getElementById('gmail-triage-no-chips').hidden = false;
        return;
    }
    const shown = stored[SHOWN_KEY] ?? {};
    const container = document.getElementById('gmail-triage-chips');
    const checkboxes = [];
    for (const chip of chips) {
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.dataset.label = chip.label;
        if (shown[chip.label] === undefined) {
            checkbox.checked = chip.shownByDefault;
        } else {
            checkbox.checked = shown[chip.label];
        }
        checkbox.addEventListener('change', () => saveShown(checkboxes));
        checkboxes.push(checkbox);
        const label = document.createElement('label');
        label.append(checkbox, ` ${chip.text}`);
        container.append(label);
    }
}

renderGmailTriageChips();
