// Add a sticky bar above the Gmail inbox whose buttons search for rows by label.
// Add select chips too while the select experiment is on: hover one to select its rows, click it to archive them.

// Give a reader time to reach the second key after "*", without letting a stray "*" arm a much later one.
const CHORD_TIMEOUT_MS = 1500;

// Recount on a timer, since Gmail re-renders the list as mail arrives and as rows get archived.
const REFRESH_INTERVAL_MS = 1000;

const RETIRE_EVENT = 'base-gmail-triage-select-retire';
const RETIRED_EVENT = 'base-content-script-retired';
const BAR_ID = 'base-gmail-triage-bar';
const STYLE_ID = 'base-gmail-triage-style';
const EDGE_ATTRIBUTE = 'data-base-triage-label';

// Turn the select experiment off by setting this localStorage key to "off" from the console.
const SELECT_EXPERIMENT_STORAGE_KEY = 'base-gmail-triage-select-experiment';

// Share the chips this machine shows with an injected test copy, which runs in the page and can't reach extension storage.
const SHOWN_ATTRIBUTE = 'data-base-triage-shown';

// List one button per Gmail label; a row carrying several labels takes the edge color of the first one listed.
// Skip rows carrying any of a button's skipped labels, so archiving it can't take mail that still asks something of you.
// "*" then "m" - Select the rows labeled merged.
const LABEL_BUTTONS = [
    {
        label: 'merged',
        skippedLabels: [],
        text: 'Merged',
        key: 'm',
        color: '#8250df',
        shownByDefault: true,
    },
    {
        label: 'approved',
        skippedLabels: ['author', 'review-requested'],
        text: 'Approved',
        key: null,
        color: '#1a7f37',
        shownByDefault: true,
    },
    {
        label: 'jira',
        skippedLabels: [],
        text: 'Jira',
        key: null,
        color: '#0c66e4',
        shownByDefault: false,
    },
    {
        label: 'github',
        skippedLabels: [],
        text: 'GitHub',
        key: null,
        color: '#59636e',
        shownByDefault: false,
    },
];

let starPressedAt = null;

function isSelectExperimentOn() {
    return localStorage.getItem(SELECT_EXPERIMENT_STORAGE_KEY) !== 'off';
}

// Read the setting once at load, since the chips get built once; refresh the tab to apply a change.
const selectExperimentOn = isSelectExperimentOn();

// Hold the buttons this machine shows, picked from LABEL_BUTTONS once the settings load.
let shownButtons = [];

function rowLabels(row) {
    const labels = [];
    for (const label of row.querySelectorAll('.ar.as .at')) {
        labels.push(label.getAttribute('title') || label.innerText);
    }
    return labels;
}

function visibleRows() {
    const rows = [];
    for (const row of document.querySelectorAll('tr.zA')) {
        if (row.offsetParent !== null) {
            rows.push(row);
        }
    }
    return rows;
}

function isRowWanted(row, button) {
    if (button === null) {
        return false;
    }
    const labels = rowLabels(row);
    if (!labels.includes(button.label)) {
        return false;
    }
    for (const skippedLabel of button.skippedLabels) {
        if (labels.includes(skippedLabel)) {
            return false;
        }
    }
    return true;
}

// Mark each row with the label of the first button that would pick it, so the stylesheet can color its edge.
function markRowEdges(rows) {
    for (const row of rows) {
        let edgeLabel = null;
        for (const button of shownButtons) {
            if (isRowWanted(row, button)) {
                edgeLabel = button.label;
                break;
            }
        }
        if (edgeLabel === null) {
            row.removeAttribute(EDGE_ATTRIBUTE);
        } else {
            row.setAttribute(EDGE_ATTRIBUTE, edgeLabel);
        }
    }
}

// Collect every element scrolling the list, so ticking a checkbox can't scroll the page.
function scrollContainers() {
    const containers = [document.scrollingElement];
    let element = document.querySelector('tr.zA');
    while (element !== null) {
        if (element.scrollHeight > element.clientHeight) {
            containers.push(element);
        }
        element = element.parentElement;
    }
    return containers;
}

// Run a selection change without moving the page: Gmail focuses each clicked checkbox, and focus scrolls that row into view.
function withoutScrolling(change) {
    const containers = scrollContainers();
    const positions = [];
    for (const container of containers) {
        positions.push(container.scrollTop);
    }
    const focusedBefore = document.activeElement;
    try {
        change();
    } finally {
        for (let index = 0; index < containers.length; index++) {
            containers[index].scrollTop = positions[index];
        }
        if (focusedBefore !== null && focusedBefore !== document.activeElement) {
            focusedBefore.focus({ preventScroll: true });
        }
    }
}

// Select exactly the rows the button picks, clearing the rest, so each pick leaves a known selection; a null button clears them all.
function selectButtonRows(button) {
    withoutScrolling(() => setButtonRowsChecked(button));
}

function setButtonRowsChecked(button) {
    for (const row of visibleRows()) {
        const checkbox = row.querySelector('[role="checkbox"]');
        if (checkbox === null) {
            continue;
        }
        const isChecked = checkbox.getAttribute('aria-checked') === 'true';

        // Click rather than set state, so Gmail's toolbar and selection count follow along.
        if (isChecked !== isRowWanted(row, button)) {
            checkbox.click();
        }
    }
}

function installStyle() {
    if (document.getElementById(STYLE_ID) !== null) {
        return;
    }
    const style = document.createElement('style');
    style.id = STYLE_ID;
    let css = '';
    if (selectExperimentOn) {
        for (const button of LABEL_BUTTONS) {
            css += `tr.zA[${EDGE_ATTRIBUTE}="${button.label}"] { box-shadow: inset 4px 0 0 ${button.color}; }\n`;
        }
    }

    // Wrap the bar onto its own line inside the sticky toolbar: on the toolbar's line, the buttons Gmail adds on selection push it out from under the mouse.
    css += `[gh="tm"]:has(> #${BAR_ID}) { flex-wrap: wrap; height: auto; }\n`;

    // Keep the toolbar its full height on search pages, where it shares a fixed-height column with the list and would otherwise shrink, letting the bar spill over the first row.
    css += `[gh="tm"]:has(> #${BAR_ID}) { flex-shrink: 0; }\n`;

    // Lift the bar above the wrapper's absolutely positioned ::before backdrop, which otherwise swallows every mouse event aimed at the bar.
    css += `#${BAR_ID} { position: relative; z-index: 1; flex-basis: 100%; box-sizing: border-box; display: flex; gap: 8px; align-items: center; padding: 8px 16px; font: 13px/1.4 "Google Sans", Roboto, sans-serif; }\n`;
    css += `#${BAR_ID} button { display: flex; gap: 6px; align-items: center; border: 1px solid #dadce0; border-radius: 16px; background: #fff; padding: 4px 12px; cursor: pointer; font: inherit; }\n`;
    css += `#${BAR_ID} button:hover:not(:disabled) { background: #f1f3f4; }\n`;
    css += `#${BAR_ID} button:disabled { opacity: 0.4; cursor: default; }\n`;
    css += `#${BAR_ID} .swatch { width: 10px; height: 10px; border-radius: 50%; }\n`;
    css += `#${BAR_ID} .count { font-weight: 600; }\n`;
    css += `#${BAR_ID} .hint { color: #5f6368; }\n`;
    style.textContent = css;
    document.head.appendChild(style);
}

// Press Gmail's own archive button, so its "Undo" toast and "z" shortcut still work.
function archiveSelection() {
    let archiveButton = null;
    for (const button of document.querySelectorAll('[act="7"]')) {
        if (button.offsetParent !== null) {
            archiveButton = button;
        }
    }
    if (archiveButton === null) {
        return;
    }

    // Send the full press, since Gmail's toolbar buttons act on mousedown and mouseup rather than click.
    for (const type of ['mousedown', 'mouseup', 'click']) {
        archiveButton.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
    }
}

function archiveButtonRows(button) {
    selectButtonRows(button);
    archiveSelection();
}

function buildClearChip() {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.textContent = 'Clear';
    chip.title = 'Hover to clear the selection';
    chip.addEventListener('mouseenter', () => selectButtonRows(null));
    return chip;
}

function buildLabelChip(button) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.dataset.label = button.label;
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = button.color;
    const countSpan = document.createElement('span');
    countSpan.className = 'count';
    chip.append(swatch, button.text, countSpan);
    chip.title = 'Hover to select (it stays selected), click to archive';
    if (button.key !== null) {
        chip.title += `, or press "* ${button.key}" to select`;
    }

    // Ignore hovers on a disabled chip, since Chrome still fires mouseenter there and selecting no rows would clear the selection.
    chip.addEventListener('mouseenter', () => {
        if (chip.disabled) {
            return;
        }
        selectButtonRows(button);
    });
    chip.addEventListener('click', () => archiveButtonRows(button));
    return chip;
}

// Derive the query from the button's labels, so the search finds the same rows a hover picks.
function searchQuery(button) {
    const terms = ['in:inbox', `label:${button.label}`];
    for (const skippedLabel of button.skippedLabels) {
        terms.push(`-label:${skippedLabel}`);
    }
    return terms.join(' ');
}

function buildSearchChip(button) {
    const chip = document.createElement('button');
    chip.type = 'button';
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = button.color;
    chip.append(swatch, `Search ${button.text}`);
    const query = searchQuery(button);
    chip.title = query;

    // Write Gmail's own search route, which spells each space as "+".
    chip.addEventListener('click', () => {
        location.hash = `#search/${encodeURIComponent(query).replaceAll('%20', '+')}`;
    });
    return chip;
}

// Build the chips once and only update their counts, so a refresh never swaps out the chip under the mouse mid-click.
function buildBar() {
    const bar = document.createElement('div');
    bar.id = BAR_ID;
    if (selectExperimentOn) {
        bar.append(buildClearChip());
        for (const button of shownButtons) {
            bar.append(buildLabelChip(button));
        }
    }
    for (const button of shownButtons) {
        bar.append(buildSearchChip(button));
    }
    if (selectExperimentOn) {
        const hint = document.createElement('span');
        hint.className = 'hint';
        bar.append(hint);
    }
    return bar;
}

// Find the sticky wrapper around Gmail's list toolbar (refresh, more), so the bar stays put with it while the list scrolls.
function visibleStickyToolbar() {
    for (const wrapper of document.querySelectorAll('[gh="tm"]')) {
        if (wrapper.offsetParent !== null) {
            return wrapper;
        }
    }
    return null;
}

function countRowsLeft(rows) {
    let left = 0;
    for (const row of rows) {
        if (!row.hasAttribute(EDGE_ATTRIBUTE)) {
            left++;
        }
    }
    return left;
}

function updateSelectChips(bar, rows) {
    for (const button of shownButtons) {
        let count = 0;
        for (const row of rows) {
            if (isRowWanted(row, button)) {
                count++;
            }
        }
        const chip = bar.querySelector(`button[data-label="${button.label}"]`);
        chip.querySelector('.count').textContent = String(count);

        // Disable a chip with no rows to pick, so it reads as dimmed and a click can't archive.
        chip.disabled = count === 0;
    }
    bar.querySelector('.hint').textContent = `${countRowsLeft(rows)} of ${rows.length} left`;
}

function refresh() {
    const rows = visibleRows();
    if (rows.length === 0) {
        return;
    }
    if (selectExperimentOn) {
        markRowEdges(rows);
    }
    let bar = document.getElementById(BAR_ID);
    if (bar === null) {
        bar = buildBar();
    }
    const stickyToolbar = visibleStickyToolbar();
    if (stickyToolbar === null) {
        return;
    } else if (bar.parentElement !== stickyToolbar) {
        stickyToolbar.append(bar);
    }
    if (selectExperimentOn) {
        updateSelectChips(bar, rows);
    }
}

function isTypingTarget(element) {
    if (element.isContentEditable) {
        return true;
    }
    return element.closest('input, textarea, select') !== null;
}

function isStarArmed() {
    if (starPressedAt === null) {
        return false;
    }
    return Date.now() - starPressedAt <= CHORD_TIMEOUT_MS;
}

function buttonForKey(key) {
    for (const button of shownButtons) {
        if (button.key === key) {
            return button;
        }
    }
    return null;
}

// Listen in the capture phase, so the chord's second key reaches us before Gmail's own shortcuts act on it.
function handleKeydown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) {
        return;
    } else if (isTypingTarget(event.target)) {
        return;
    }

    // Leave "*" itself to Gmail too, so its own "* a" and "* n" chords keep working.
    if (event.key === '*') {
        starPressedAt = Date.now();
        return;
    }
    const starArmed = isStarArmed();
    starPressedAt = null;
    const button = buttonForKey(event.key);
    if (button === null) {
        return;
    } else if (!starArmed) {
        return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    selectButtonRows(button);
}

function hasExtensionStorage() {
    if (typeof chrome === 'undefined') {
        return false;
    }
    return chrome.storage !== undefined;
}

function defaultShownLabels() {
    const labels = [];
    for (const button of LABEL_BUTTONS) {
        if (button.shownByDefault) {
            labels.push(button.label);
        }
    }
    return labels;
}

// List every chip for the options page, so its checkboxes always match the code running here.
async function saveChips() {
    const chips = [];
    for (const button of LABEL_BUTTONS) {
        chips.push({
            label: button.label,
            text: button.text,
            shownByDefault: button.shownByDefault,
        });
    }
    await chrome.storage.local.set({ [CHIPS_KEY]: chips });
}

// Read the labels to show from extension storage, falling back to each button's default until the options page saves a choice.
async function storedShownLabels() {
    const stored = await chrome.storage.local.get(SHOWN_KEY);
    const shown = stored[SHOWN_KEY];
    if (shown === undefined) {
        return defaultShownLabels();
    }
    const labels = [];
    for (const button of LABEL_BUTTONS) {
        if (shown[button.label] === undefined) {
            if (button.shownByDefault) {
                labels.push(button.label);
            }
        } else if (shown[button.label]) {
            labels.push(button.label);
        }
    }
    return labels;
}

// Read the labels the installed copy shared, so an injected test copy shows the same chips; with no installed copy running, show the defaults.
function sharedShownLabels() {
    const shared = document.documentElement.getAttribute(SHOWN_ATTRIBUTE);
    if (shared === null) {
        return defaultShownLabels();
    }
    return JSON.parse(shared);
}

function showLabels(labels) {
    shownButtons = [];
    for (const button of LABEL_BUTTONS) {
        if (labels.includes(button.label)) {
            shownButtons.push(button);
        }
    }

    // Rebuild the bar on the next refresh, since it builds its chips only once.
    const bar = document.getElementById(BAR_ID);
    if (bar !== null) {
        bar.remove();
    }
}

async function loadShownLabels() {
    if (!hasExtensionStorage()) {
        showLabels(sharedShownLabels());
        return;
    }
    await saveChips();
    const labels = await storedShownLabels();
    document.documentElement.setAttribute(SHOWN_ATTRIBUTE, JSON.stringify(labels));
    showLabels(labels);
}

// Apply a choice saved from the options page right away, so the open tab needs no refresh.
function handleStorageChange(changes, areaName) {
    if (areaName !== 'local') {
        return;
    } else if (changes[SHOWN_KEY] === undefined) {
        return;
    }
    loadShownLabels().then(refresh);
}

const retireController = new AbortController();
let refreshTimer = null;

function retire() {
    retireController.abort();
    clearInterval(refreshTimer);
    if (hasExtensionStorage()) {
        chrome.storage.onChanged.removeListener(handleStorageChange);
    }
    const bar = document.getElementById(BAR_ID);
    if (bar !== null) {
        bar.remove();
    }
    const style = document.getElementById(STYLE_ID);
    if (style !== null) {
        style.remove();
    }
    document.dispatchEvent(new Event(RETIRED_EVENT));
}

// Retire any copy already running before listening, so a re-injected edit replaces it.
document.dispatchEvent(new Event(RETIRE_EVENT));
document.addEventListener(RETIRE_EVENT, retire, { signal: retireController.signal });
if (selectExperimentOn) {
    window.addEventListener('keydown', handleKeydown, { capture: true, signal: retireController.signal });
}

async function start() {
    installStyle();
    await loadShownLabels();

    // Stay down if a newer copy retired this one while the settings loaded.
    if (retireController.signal.aborted) {
        return;
    }
    if (hasExtensionStorage()) {
        chrome.storage.onChanged.addListener(handleStorageChange);
    }
    refresh();
    refreshTimer = setInterval(refresh, REFRESH_INTERVAL_MS);
}

start();
