'use strict';

const DEBUG = true;

const PROD_ENV = 'PROD';

const CURRENT_DATE_SELECTOR = '.F262Ye';

class GoogleCalendarWorkflow {
    editEventTimeout = -1;

    // List of recent characters pressed.
    recentCharacterKeysPressedBuffer = [];

    // Last time key was pressed.
    lastKeyTime = Date.now();

    // Amount of time can elapse before list of recent characters pressed is reset.
    keystrokeDelay = 1000;

    // Hold the latest "c" duplicate so an "l" pressed right after can move the copy to the next day.
    pendingDuplicate = null;
    pendingDuplicateTime = 0;

    LABEL_AND_CHAR_TO_ACTION = {
        // button label, button action.
        '*': 'toggle-prefix',
        '-': 'toggle-prefix',
        '0': 'toggle-prefix',
        '1': 'toggle-prefix',
        '2': 'toggle-prefix',
        '3': 'toggle-prefix',
        '4': 'toggle-prefix',
        '5': 'toggle-prefix',
        '6': 'toggle-prefix',
        '7': 'toggle-prefix',
        '8': 'toggle-prefix',
        '9': 'toggle-prefix',
        'a': 'mark-completed', // awesome
        'd': 'mark-completed', // done
        'n': 'mark-completed', // nope
        'o': 'mark-completed', // ok
        'x': 'remove-prefix', // remove
        'X': 'remove-prefix', // remove
        'DONE': 'mark-completed', // done
        'NOPE': 'mark-completed', // nope
        'OKAY': 'mark-completed', // ok
        'AWESOME': 'mark-completed', // awesome
    };

    FIRST_ROW_BUTTONS = [
        // button label, button classes
        ['-', ['jfk-button', 'jfk-button-standard', 'button-dash']],
        ['0', ['jfk-button', 'jfk-button-standard', 'button-0']],
        ['1', ['jfk-button', 'jfk-button-standard', 'button-1']],
        ['2', ['jfk-button', 'jfk-button-standard', 'button-2']],
        ['3', ['jfk-button', 'jfk-button-standard', 'button-3']],
        ['4', ['jfk-button', 'jfk-button-standard', 'button-4']],
        ['5', ['jfk-button', 'jfk-button-standard', 'button-5']],
        ['X', ['jfk-button', 'jfk-button-standard', 'button-x']],
        ['*', ['jfk-button', 'jfk-button-standard', 'button-star']],
    ];

    SECOND_ROW_BUTTONS = [
        // button label, button classes
        ['DONE', ['jfk-button', 'jfk-button-default', 'button-d']],
        ['NOPE', ['jfk-button', 'jfk-button-standard', 'button-n']],
        ['OKAY', ['jfk-button', 'jfk-button-standard', 'button-o']],
        ['AWESOME', ['jfk-button', 'jfk-button-standard', 'button-a']],
    ];

    BUTTON_LABEL_TO_EVENT_TITLE_PREFIX = {
        // button label, event title prefix
        '*': '*',
        '-': '-',
        '0': '0.',
        '1': '1.',
        '2': '2.',
        '3': '3.',
        '4': '4.',
        '5': '5.',
        '6': '6.',
        '7': '7.',
        '8': '8.',
        '9': '9.',
        'AWESOME': 'ツ', // awesome
        'DONE': '✓', // done
        'NOPE': '✗', // nope
        'OKAY': '▣', // ok
        'X': null, // remove
        'a': 'ツ', // awesome
        'd': '✓', // done
        'n': '✗', // nope
        'o': '▣', // ok
        'x': null, // remove
    };

    COMPLETED_EVENT_TITLE_PREFIXES = ['✓', '✗', '▣', 'ツ'];

    constructor(options) {
        this.options = options;
        this.env = options.env;

        this.debug = options.debug ? true : false;

        this.buttonClickedData = {};
        this.findEventBubbleInterval;
        this.handleMouseMoveInterval;

        this.addCustomViewSwitcher();

        this.currentDateNode;
        this.keepCurrentSelectorsUpdated();

        if (this.env === PROD_ENV) {
            this.addEventListeners();
        }
    }

    getNewEventTitle(originalCalendarEventTitle, action, eventTitlePrefix, eventCompleted, eventDate, date) {
        this.debug && console.group('getNewEventTitle');
        this.debug && console.log('originalCalendarEventTitle: "%s"', originalCalendarEventTitle);
        this.debug && console.log('action:', action);
        this.debug && console.log('eventTitlePrefix:', eventTitlePrefix);
        this.debug && console.log('eventCompleted:', eventCompleted);
        this.debug && console.log('eventDate:', eventDate);
        this.debug && console.log('date:', date);

        var newCalendarEventTitle = originalCalendarEventTitle;

        var eventTitleStartsWithNumber = /^(\d+)\. /.test(originalCalendarEventTitle);
        this.debug && console.log('eventTitleStartsWithNumber:', eventTitleStartsWithNumber);

        var eventTitleIsNumbered = /^(?:\*\*\* )?(\d+)\. /.test(originalCalendarEventTitle);
        this.debug && console.log('eventTitleIsNumbered:', eventTitleIsNumbered);

        var eventTitleStartsWithPrefix = originalCalendarEventTitle.startsWith(eventTitlePrefix);
        this.debug && console.log('eventTitleStartsWithPrefix:', eventTitleStartsWithPrefix);

        var eventTitleStartsWithStarPrefix = originalCalendarEventTitle.startsWith('*** ');
        this.debug && console.log('eventTitleStartsWithStarPrefix:', eventTitleStartsWithStarPrefix);

        var originalEventTitlePrefix = originalCalendarEventTitle.match(/(\d+\.) /);
        originalEventTitlePrefix = originalEventTitlePrefix === null ? null : originalEventTitlePrefix[1];
        this.debug && console.log('originalEventTitlePrefix: "%s"', originalEventTitlePrefix);

        var replaceEventTitleNumber = eventTitlePrefix !== originalEventTitlePrefix;
        this.debug && console.log('replaceEventTitleNumber: %s', replaceEventTitleNumber);

        // "1. " + * -> "*** 1. "
        if (action === 'toggle-prefix' && eventTitlePrefix === '*' && eventTitleStartsWithNumber) {
            newCalendarEventTitle = '*** ' + newCalendarEventTitle;
        }

        // "" + * -> "*** "
        else if (action === 'toggle-prefix' && eventTitlePrefix === '*' && !eventTitleStartsWithStarPrefix) {
            newCalendarEventTitle = '*** ' + newCalendarEventTitle;
        }

        // "*** " + * -> ""
        else if (action === 'toggle-prefix' && eventTitlePrefix === '*' && eventTitleStartsWithStarPrefix) {
            newCalendarEventTitle = newCalendarEventTitle.replace(/^\*\*\* /, '');
        }

        // "*** 1. " + * -> "1. "
        else if (
            action === 'toggle-prefix' &&
            eventTitlePrefix === '*' &&
            eventTitleStartsWithStarPrefix &&
            eventTitleIsNumbered
        ) {
            newCalendarEventTitle = newCalendarEventTitle.replace(/^\*\*\* /, '');
        }

        // "*** - " + - -> "*** "
        else if (
            action === 'toggle-prefix' &&
            eventTitlePrefix === '-' &&
            eventTitleStartsWithStarPrefix &&
            newCalendarEventTitle.match(/\*\*\* - /)
        ) {
            newCalendarEventTitle = newCalendarEventTitle.replace(/^\*\*\* - /, '*** ');
        }

        // "*** " + - -> "- "
        else if (
            action === 'toggle-prefix' &&
            eventTitlePrefix === '-' &&
            eventTitleStartsWithStarPrefix &&
            newCalendarEventTitle.match(/\*\*\* /)
        ) {
            newCalendarEventTitle = newCalendarEventTitle.replace(/^\*\*\* /, '- ');
        }

        // "*** 1. " + 2. -> "*** 2. "
        else if (
            action === 'toggle-prefix' &&
            eventTitleStartsWithStarPrefix &&
            eventTitleIsNumbered &&
            replaceEventTitleNumber
        ) {
            newCalendarEventTitle =
                '*** ' + eventTitlePrefix + ' ' + newCalendarEventTitle.replace(/^\*\*\* \d+\. /, '');
        }

        // "*** 1. " + 1. -> "*** "
        else if (action === 'toggle-prefix' && eventTitleStartsWithStarPrefix && eventTitleIsNumbered) {
            newCalendarEventTitle = newCalendarEventTitle.replace(/^(\*\*\* )(\d+\.) /, '$1');
        }

        // "*** " + 1. -> "*** 1. "
        else if (action === 'toggle-prefix' && eventTitleStartsWithStarPrefix && !eventTitleIsNumbered) {
            newCalendarEventTitle = '*** ' + eventTitlePrefix + ' ' + newCalendarEventTitle.replace(/^\*\*\* /, '');
        }

        // "3. " + - -> ""
        else if (action === 'toggle-prefix' && eventTitlePrefix === '-' && eventTitleStartsWithNumber) {
            // Remove any existing leading number prefix (e.g. "1. " in "1. My Calendar Event").
            newCalendarEventTitle = newCalendarEventTitle.replace(/^\d+\. /, '');
        } else if (action === 'toggle-prefix' && eventTitleStartsWithPrefix) {
            // Remove existing prefix if it is the same prefix as the hotkey.
            newCalendarEventTitle = newCalendarEventTitle.substr((eventTitlePrefix + ' ').length);
        }

        // "2. " + 1. -> "1. "
        else if (action === 'toggle-prefix' && !eventTitleStartsWithPrefix) {
            // Remove leading ~ character.
            newCalendarEventTitle = newCalendarEventTitle.replace(/^~ /, '');

            // Replace prefix.
            newCalendarEventTitle = eventTitlePrefix + ' ' + newCalendarEventTitle.replace(/^\d+\. /, '');
        }

        // Remove leading "Tentative: " when event is marked done.
        if (eventTitlePrefix === '✓') {
            newCalendarEventTitle = newCalendarEventTitle.replace(/^Tentative: /, '');
        }

        // Remove "Tentative: " within event title when event is no longer
        // tentative.
        if (['✓', '▣', 'ツ'].includes(eventTitlePrefix)) {
            newCalendarEventTitle = newCalendarEventTitle.replace(/Tentative: /, '');
        }

        if (action === 'mark-completed' && eventTitlePrefix !== null) {
            // Append event title prefix.
            // "✓ My Event; Dec 31, 2015; event date: Jan 1, 2016"
            // "1. My Event"
            newCalendarEventTitle = eventTitlePrefix + ' ' + newCalendarEventTitle;
        }

        // Format today.
        var monthName = date.toLocaleString('en-us', { 'month': 'short' });
        var todayFormattedDate = monthName + ' ' + date.getDate() + ', ' + date.getFullYear();
        this.debug && console.log('todayFormattedDate:', todayFormattedDate);

        // Append today's date and the original calendar event date to
        // the new calendar event title when the event is marked
        // completed (done, nope, okay, awesome).
        if (eventCompleted) {
            newCalendarEventTitle += ';' + ' ' + todayFormattedDate + ';' + ' event date: ' + eventDate;
        }

        this.debug && console.log('newCalendarEventTitle: "%s"', newCalendarEventTitle);
        this.debug && console.groupEnd();

        return newCalendarEventTitle;
    }

    getCellDateMatchString(cell) {
        this.debug && console.group('getCellDateMatchString');
        this.debug && console.log('cell:', cell);
    }

    isOnCustomWeekPage() {
        return (
            (window.location.pathname.endsWith('/customweek') ||
                window.location.pathname.indexOf('/customweek/') !== -1) &&
            document.querySelector('[aria-label="Start date"]') === null &&
            document.querySelector('[aria-label="End date"]') === null &&
            document.querySelector('[aria-label="Title"]') === null
        );
    }

    dismissSendUpdateEmailsToExistingGoogleCalendarGuestsDialog() {
        this.debug && console.info('dismissSendUpdateEmailsToExistingGoogleCalendarGuestsDialog');

        return new Promise((resolve, reject) => {
            waitMilliseconds(500)
                .then(() => waitUntilElementExists('[role="dialog"]', undefined, 3000))
                .then((dialog) => {
                    if (dialog) {
                        var dialogLabelledByIdentifier = dialog.getAttribute('aria-labelledby');
                        if (dialogLabelledByIdentifier) {
                            // Ensure that current dialog is "Would you like to send update emails to existing Google Calendar guests?".
                            var dialogLabelledByNode = document.getElementById(dialogLabelledByIdentifier);
                            if (
                                dialogLabelledByNode &&
                                dialogLabelledByNode.innerText ===
                                    'Would you like to send update emails to existing Google Calendar guests?'
                            ) {
                                // Click the "Don't send" button.
                                var dialogButtons = dialog.querySelectorAll('[role="button"]');
                                var dialogDontSendButtons = Array.from(dialogButtons).filter(
                                    (button) => button.innerText === "Don't send",
                                );
                                if (dialogDontSendButtons.length !== 1) {
                                    alert('Error: Multiple "Don\'t send" buttons found');
                                } else {
                                    var dialogDontSendButton = dialogDontSendButtons[0];

                                    dialogDontSendButton.style.backgroundColor = 'lawngreen';
                                    dialogDontSendButton.style.outline = '5px dashed #333';

                                    dialogDontSendButton.click();
                                    console.log('"Don\'t send" button clicked:', dialogDontSendButton);
                                }
                            }
                        }
                    }

                    resolve();
                });
        });
    }

    clickEditRecurringEventDialogOptionThisEvent() {
        this.debug && console.info('clickEditRecurringEventDialogOptionThisEvent');

        return new Promise((resolve, reject) => {
            var dialog = document.querySelector('[role="dialog"]');
            if (dialog) {
                var dialogLabelledByIdentifier = dialog.getAttribute('aria-labelledby');
                if (dialogLabelledByIdentifier) {
                    // Ensure that current dialog is "Edit recurring event".
                    var dialogLabelledByNode = document.getElementById(dialogLabelledByIdentifier);
                    if (dialogLabelledByNode && dialogLabelledByNode.innerText === 'Edit recurring event') {
                        // Remove option highlights.
                        dialog
                            .querySelectorAll('[role="radiogroup"] [id^="label-"]')
                            .forEach((node) => node.removeAttribute('style'));

                        // Ensure that the "This event" option is selected (and not
                        // the "This and following events" option or any other
                        // option).
                        var dialogRadioChecked = dialog.querySelector('[type="radio"]:checked');
                        if (dialogRadioChecked) {
                            var dialogRadioLabelledByIdentifier = dialogRadioChecked.getAttribute('aria-labelledby');
                            if (dialogRadioLabelledByIdentifier) {
                                var dialogRadioLabelledByNode = document.getElementById(
                                    dialogRadioLabelledByIdentifier,
                                );
                                dialogRadioLabelledByNode &&
                                    this.debug &&
                                    console.log('current selected option: "%s"', dialogRadioLabelledByNode.innerText);
                                if (dialogRadioLabelledByNode) {
                                    if (dialogRadioLabelledByNode.innerText === 'This event') {
                                        console.log('OK - "This event" is selected');

                                        dialogRadioLabelledByNode.style.backgroundColor = 'lawngreen';
                                        dialogRadioLabelledByNode.style.outline = '1px dashed #333';

                                        // Click the "OK" button now that basic
                                        // checks have passed.
                                        var dialogButtons = dialog.querySelectorAll('[data-mdc-dialog-action="ok"]');
                                        var dialogOkButtons = Array.from(dialogButtons).filter(
                                            (button) => button.innerText === 'OK',
                                        );
                                        if (dialogOkButtons.length === 0) {
                                            console.warn('No "OK" buttons found');
                                            alert('Error: No "OK" buttons found');
                                        } else if (dialogOkButtons.length !== 1) {
                                            console.warn('Multiple "OK" buttons found:', dialogOkButtons);
                                            alert('Error: Multiple "OK" buttons found');
                                        } else {
                                            var dialogOkButton = dialogOkButtons[0];
                                            dialogOkButton.click();
                                            console.log('ok button clicked:', dialogOkButton);
                                        }
                                    } else {
                                        console.warn('FAIL - "This event" isn\'t selected yet');

                                        dialogRadioLabelledByNode.style.backgroundColor = 'red';
                                        dialogRadioLabelledByNode.style.outline = '1px dashed #333';
                                    }
                                }
                            }
                        }
                    }
                }
            }

            resolve();
        });
    }

    isEditRecurringEventDialogOpen() {
        var dialog = document.querySelector('[role="dialog"]');
        if (dialog) {
            var dialogLabelledByIdentifier = dialog.getAttribute('aria-labelledby');
            if (dialogLabelledByIdentifier) {
                var dialogLabelledByNode = document.getElementById(dialogLabelledByIdentifier);
                if (dialogLabelledByNode && dialogLabelledByNode.innerText === 'Edit recurring event') {
                    this.debug && console.log('dialog open: "Edit recurring event"');
                    return true;
                }
            }
        }

        return false;
    }

    clickAreYouSureChangesOnlyReflectedOnOwnCalendarOptionOk() {
        this.debug && console.log('clickAreYouSureChangesOnlyReflectedOnOwnCalendarOptionOk');
        var dialog = document.querySelector('[role="dialog"]');
        if (
            dialog &&
            dialog.innerText ===
                'Are you sure?\n' +
                    'You are about to make changes that will only be reflected on your own calendar.\n' +
                    'Cancel\n' +
                    'OK'
        ) {
            // Click the "OK" button now that basic checks have passed.
            var dialogButtons = dialog.querySelectorAll('[role="button"]');
            var dialogOkButtons = Array.from(dialogButtons).filter((button) => button.innerText === 'OK');
            if (dialogOkButtons.length === 0) {
                console.warn('No "OK" buttons found');
                alert('Error: No "OK" buttons found');
            } else if (dialogOkButtons.length !== 1) {
                console.warn('Multiple "OK" buttons found:', dialogOkButtons);
                alert('Error: Multiple "OK" buttons found');
            } else {
                var dialogOkButton = dialogOkButtons[0];
                dialogOkButton.click();
                console.log('ok button clicked:', dialogOkButton);
            }
        }
    }

    isAreYouSureDialogOpen() {
        var dialog = document.querySelector('[role="dialog"]');
        if (dialog) {
            var dialogLabelledByIdentifier = dialog.getAttribute('aria-labelledby');
            if (dialogLabelledByIdentifier) {
                var dialogLabelledByNode = document.getElementById(dialogLabelledByIdentifier);
                if (dialogLabelledByNode && dialogLabelledByNode.innerText === 'Edit recurring event') {
                    this.debug && console.log('dialog open: "Edit recurring event"');
                    return true;
                }
            }
        }

        return false;
    }

    isAreYouSureChangesOnlyReflectedOnOwnCalendarDialogOpen() {
        var dialog = document.querySelector('[role="dialog"]');
        if (
            dialog &&
            dialog.innerText ===
                'Are you sure?\n' +
                    'You are about to make changes that will only be reflected on your own calendar.\n' +
                    'Cancel\n' +
                    'OK'
        ) {
            return true;
        }

        return false;
    }

    waitUntilOnCustomWeekPage(
        autoClickEditRecurringEventDialogOptionThisEvent = false,
        autoClickAreYouSureChangesOnlyReflectedOnOwnCalendarOptionOk = false,
    ) {
        this.debug && console.group('waitUntilOnCustomWeekPage');
        this.debug &&
            console.log(
                'waitUntilOnCustomWeekPage.autoClickEditRecurringEventDialogOptionThisEvent:',
                autoClickEditRecurringEventDialogOptionThisEvent,
            );
        this.debug &&
            console.log(
                'waitUntilOnCustomWeekPage.autoClickAreYouSureChangesOnlyReflectedOnOwnCalendarOptionOk:',
                autoClickAreYouSureChangesOnlyReflectedOnOwnCalendarOptionOk,
            );
        return new Promise((resolve, reject) => {
            var checkCustomWeekPageInterval = setInterval(() => {
                if (this.isOnCustomWeekPage()) {
                    this.debug && console.log('waitUntilOnCustomWeekPage.isOnCustomWeekPage');
                    clearInterval(checkCustomWeekPageInterval);
                    this.debug && console.groupEnd();
                    resolve();
                } else if (autoClickEditRecurringEventDialogOptionThisEvent && this.isEditRecurringEventDialogOpen()) {
                    this.debug &&
                        console.log(
                            'waitUntilOnCustomWeekPage: autoClickEditRecurringEventDialogOptionThisEvent && isEditRecurringEventDialogOpen',
                        );
                    clearInterval(checkCustomWeekPageInterval);
                    this.clickEditRecurringEventDialogOptionThisEvent()
                        .then(() => this.dismissSendUpdateEmailsToExistingGoogleCalendarGuestsDialog())
                        .then(() => {
                            this.debug && console.groupEnd();
                            resolve();
                        });
                } else if (
                    autoClickAreYouSureChangesOnlyReflectedOnOwnCalendarOptionOk &&
                    this.isAreYouSureChangesOnlyReflectedOnOwnCalendarDialogOpen()
                ) {
                    this.debug &&
                        console.log(
                            'waitUntilOnCustomWeekPage: autoClickAreYouSureChangesOnlyReflectedOnOwnCalendarOptionOk && isAreYouSureDialogOpen',
                        );
                    clearInterval(checkCustomWeekPageInterval);
                    this.clickAreYouSureChangesOnlyReflectedOnOwnCalendarOptionOk();
                    this.debug && console.groupEnd();
                    resolve();
                } else {
                    this.debug && console.log('waitUntilOnCustomWeekPage.else');
                }
            }, 200);
        });
    }

    insertAfter(newNode, referenceNode) {
        referenceNode.parentNode.insertBefore(newNode, referenceNode.nextSibling);
    }

    clickEventBubbleEditButton() {
        this.debug && console.group('clickEventBubbleEditButton');
        return new Promise((resolve, reject) => {
            var editEventButton = document.querySelector('[aria-label="Edit event"]');
            if (editEventButton) {
                editEventButton.click();
                this.debug && console.groupEnd();
                resolve(editEventButton);
            } else {
                this.debug && console.groupEnd();

                // Reject so the caller's chain stops with an error, never waiting on an edit page that won't open.
                reject(new Error('Edit event button not found'));
            }
        });
    }

    clickEventBubbleOptionsDuplicate() {
        this.debug && console.group('clickEventBubbleOptionsDuplicate');

        return new Promise((resolve, reject) => {
            waitUntilElementVisible('[aria-label="Options"]')
                .then((optionsButton) => {
                    optionsButton.click();
                })
                .then(() => {
                    // Update: The aria-label attribute ([aria-label="Duplicate"])
                    // seems to have disappeared so this no longer works:
                    //   waitUntilElementVisible('[aria-label="Duplicate"]')
                    return (
                        new Promise((resolve, reject) => {
                            var menus = document.querySelectorAll('[role="menu"]');
                            for (var i = 0; i < menus.length; i++) {
                                var menu = menus[i];
                                console.log(i, menu);
                                if (menu.innerText.indexOf('\nDuplicate\n') !== -1) {
                                    var menuItems = menu.querySelectorAll('[role="menuitem"]');
                                    for (var j = 0; j < menuItems.length; j++) {
                                        var menuItem = menuItems[j];
                                        if (menuItem.innerText === 'Duplicate') {
                                            resolve(menuItem);
                                            break;
                                        }
                                    }

                                    break;
                                }
                            }
                        })
                            // Add delay before simulating click on the duplicate
                            // option. Without the delay, it seems to not trigger the
                            // simulated click.
                            .then((duplicateEventOption) => {
                                this.debug && console.log('duplicate event option found:', duplicateEventOption);
                                return new Promise((resolve) => {
                                    this.debug && console.log('waiting');
                                    setTimeout(() => {
                                        this.debug && console.log('wait done');
                                        resolve(duplicateEventOption);
                                    }, 200);
                                });
                            })
                            .then((duplicateEventOption) => {
                                // Click using a "mousedown" event followed by a
                                // "mouseup" event as calling .click() on the object
                                // doesn't seem to trigger the click action to
                                // duplicate the event:
                                //   duplicateEventOption.click();

                                duplicateEventOption.dispatchEvent(
                                    new Event('mousedown', {
                                        'bubbles': true,
                                    }),
                                );

                                duplicateEventOption.dispatchEvent(
                                    new Event('mouseup', {
                                        'bubbles': true,
                                    }),
                                );

                                this.debug && console.log('duplicate event option clicked');
                            })
                    );
                })
                .then(() => {
                    this.debug && console.log('finally resolving');
                    resolve();
                    this.debug && console.groupEnd();
                });
        });
    }

    getEventActionContainer() {
        var eventActionContainer = document.querySelector('.gcw-container');
        return eventActionContainer;
    }

    showEventActionContainer(eventActionContainer) {
        // this.debug && console.log('showEventActionContainer');
        eventActionContainer = eventActionContainer || this.getEventActionContainer();
        if (eventActionContainer) {
            eventActionContainer.style.display = '';
        }
    }

    hideEventActionContainer(eventActionContainer) {
        // this.debug && console.log('hideEventActionContainer');
        eventActionContainer = eventActionContainer || this.getEventActionContainer();
        if (eventActionContainer) {
            eventActionContainer.style.display = 'none';
        }
    }

    getEventBubble() {
        var eventBubble = document.querySelector('#xDetDlg[data-eventid]');
        return eventBubble;
    }

    updateEventBubbleMetaPosition(eventBubble, eventActionContainer) {
        eventBubble = eventBubble || this.getEventBubble();
        eventActionContainer = eventActionContainer || this.getEventActionContainer();

        var eventBubbleVisible = eventBubble && isVisible(eventBubble);
        if (eventBubble && eventBubbleVisible && eventActionContainer) {
            var eventBubbleRect = eventBubble.getBoundingClientRect();
            var top = eventBubbleRect.y + eventBubbleRect.height;
            var left = eventBubbleRect.x;
            // console.log(top, left);
            if (top && left) {
                eventActionContainer.style.top = top + 'px';
                eventActionContainer.style.left = left + 'px';
                this.showEventActionContainer(eventActionContainer);
            }
        } else if ((!eventBubble || !eventBubbleVisible) && eventActionContainer) {
            this.hideEventActionContainer(eventActionContainer);
        }
    }

    modifyEventBubble(attempt) {
        // this.debug && console.group('modify event bubble');

        attempt = attempt || 0;
        attempt += 1;
        // this.debug && console.log('attempt', attempt);

        if (attempt >= 5) {
            // this.debug && console.log('too many attempts');
            // this.debug && console.groupEnd();
            return;
        }

        var eventBubble = this.getEventBubble();
        if (!eventBubble) {
            // Hide event action buttons when there is no event bubble.
            this.hideEventActionContainer();

            setTimeout(() => {
                this.modifyEventBubble(attempt);
            }, 500);
            // this.debug && console.log('will try again soon');
            // this.debug && console.groupEnd();
            return;
        }

        var editEventButton = eventBubble.querySelector('[data-tooltip="Edit event"]');
        var eventEditable = editEventButton ? true : false;
        if (!eventEditable) {
            // this.debug && console.log('event not editable');
            // this.debug && console.groupEnd();
            return;
        }

        // this.debug && console.log('will modify event bubble');
        // this.debug && console.groupEnd();

        var eventActionContainer = this.getEventActionContainer();
        if (!eventActionContainer) {
            eventActionContainer = document.createElement('div');
            eventActionContainer.classList.add('gcw-container');
            // this.debug && console.log('new event bubble meta item:', eventActionContainer);

            var firstRowEventActions = document.createElement('div');
            for (var i in this.FIRST_ROW_BUTTONS) {
                var buttonLabel = this.FIRST_ROW_BUTTONS[i][0];
                var buttonAction = this.LABEL_AND_CHAR_TO_ACTION[buttonLabel];
                var buttonClassNames = this.FIRST_ROW_BUTTONS[i][1];
                var button = document.createElement('button');
                button.classList.add(...buttonClassNames);
                button.innerHTML = '<u>' + buttonLabel[0] + '</u>' + buttonLabel.slice(1);
                button.setAttribute('data-action', buttonAction);
                button.setAttribute('data-label', buttonLabel);
                firstRowEventActions.appendChild(button);
            }
            eventActionContainer.appendChild(firstRowEventActions);

            var secondRowEventActions = document.createElement('div');
            for (var i in this.SECOND_ROW_BUTTONS) {
                var buttonLabel = this.SECOND_ROW_BUTTONS[i][0];
                var buttonAction = this.LABEL_AND_CHAR_TO_ACTION[buttonLabel];
                var buttonClassNames = this.SECOND_ROW_BUTTONS[i][1];
                var button = document.createElement('button');
                button.classList.add(...buttonClassNames);
                button.innerHTML = '<u>' + buttonLabel[0] + '</u>' + buttonLabel.slice(1);
                button.setAttribute('data-action', buttonAction);
                button.setAttribute('data-label', buttonLabel);
                secondRowEventActions.appendChild(button);
            }
            eventActionContainer.appendChild(secondRowEventActions);

            eventActionContainer.style.position = 'absolute';
            eventActionContainer.style.top = '0';
            eventActionContainer.style.left = '0';
            eventActionContainer.style.zIndex = '9999';
            document.body.appendChild(eventActionContainer);
        }

        this.updateEventBubbleMetaPosition(eventBubble, eventActionContainer);
    }

    lookForEventBubble() {
        this.modifyEventBubble();

        // Stop any existing check to update event bubble position.
        clearInterval(this.findEventBubbleInterval);

        // Update event bubble position for the next few seconds.
        var eventBubble = this.getEventBubble();
        var eventActionContainer = this.getEventActionContainer();
        this.findEventBubbleInterval = setInterval(() => {
            this.updateEventBubbleMetaPosition(eventBubble, eventActionContainer);
        }, 50);

        setTimeout(() => {
            clearInterval(this.findEventBubbleInterval);
        }, 3000);
    }

    eventPageClickSaveButton() {
        this.debug && console.group('eventPageClickSaveButton');
        return new Promise((resolve, reject) => {
            waitUntilElementExists('[aria-label="Save"]').then((saveButton) => {
                saveButton.click();
                this.debug && console.log('eventPageClickSaveButton: save button clicked');
                this.debug && console.groupEnd();
                resolve();
            });
        });
    }

    // TODO: Make this a promise.
    clickEventBubbleDeleteButton() {
        this.debug && console.info('clickEventBubbleDeleteButton');
        var deleteEventButton = document.querySelector('[aria-label="Delete event"]');
        this.debug && console.log('deleteEventButton:', deleteEventButton);
        deleteEventButton.click();
    }

    handleKeyEvent(event) {
        // this.debug && console.info('handleKeyEvent');
        var character = event.key;
        // this.debug && console.log('character:', character);

        clearTimeout(this.editEventTimeout);

        if (event.getModifierState('CapsLock')) {
            this.debug && console.warn('caps lock is on');
        }

        // Ignore events with modifiers.
        if (event.altKey) {
            return;
        }
        if (event.ctrlKey) {
            return;
        }
        if (event.metaKey) {
            return;
        }

        // Only track a sequence of keystrokes when numeric keys are pressed.
        if ('0123456789'.indexOf(character) !== -1) {
            const currentTime = Date.now();

            // Reset list of recently pressed characters when enough time has
            // elapsed.
            if (currentTime - this.lastKeyTime > this.keystrokeDelay) {
                this.recentCharacterKeysPressedBuffer = [];
            }

            this.recentCharacterKeysPressedBuffer.push(character);
            this.lastKeyTime = currentTime;

            // console.log(this.recentCharacterKeysPressedBuffer);
            // console.log('"%s. "', this.recentCharacterKeysPressedBuffer.join(''));
        } else {
            // Reset list of recently pressed characters when a non-numeric key
            // is pressed.
            this.recentCharacterKeysPressedBuffer = [];
        }

        var eventBubble = this.getEventBubble();

        // Delete event.
        if (eventBubble && character === '#') {
            this.debug && console.log('delete event');
            this.clickEventBubbleDeleteButton();

            // Copy event (duplicate).
        } else if (eventBubble && character === 'c' && !event.repeat) {
            this.debug && console.log('copy event');
            this.pendingDuplicate = this.clickEventBubbleOptionsDuplicate();
            this.pendingDuplicateTime = Date.now();

            // Copy event to the next day ("c" then "l", or "l" while holding "c").
        } else if (character === 'l' && this.isDuplicatePending()) {
            this.debug && console.log('copy event to next day');

            // Keep the "l" out of the copy's focused title field.
            event.preventDefault();
            var pendingDuplicate = this.pendingDuplicate;
            this.pendingDuplicate = null;
            pendingDuplicate.then(() => this.changeEditPageEventDay('increase'));

            // Set calendar event prefix.
        } else if (eventBubble && this.recentCharacterKeysPressedBuffer.length) {
            this.debug && console.log('set calendar event prefix');
            event.preventDefault();

            var updateCalendarEventTitle = ((label, action, eventTitlePrefix) => {
                return () => {
                    // console.log('timeout reached');
                    this.updateCalendarEventTitle(label, action, eventTitlePrefix);
                };
            })(
                character, // label
                'toggle-prefix', // action
                this.recentCharacterKeysPressedBuffer.join('') + '.', // eventTitlePrefix
            );

            // Wait a bit for another key to be pressed when only 1 key has been
            // pressed.
            if (this.recentCharacterKeysPressedBuffer.length === 1) {
                this.editEventTimeout = setTimeout(updateCalendarEventTitle, 1000);

                // Otherwise, start updating calendar event without waiting for more
                // key presses.
            } else {
                updateCalendarEventTitle();
            }

            // Take requested action when event bubble is open and a keyboard shortcut matching the key pressed is found.
        } else if (eventBubble && character in this.LABEL_AND_CHAR_TO_ACTION) {
            event.preventDefault();
            this.doCharacterAction(character);

            // Decrease selected event day.
        } else if (character === 'ArrowLeft' && this.getEventBubble()) {
            this.debug && console.log('decrease selected event day; arrow key:', character);
            this.decreaseSelectedEventDay();

            // Increase/decrease selected event day.
        } else if (character === 'ArrowRight' && this.getEventBubble()) {
            this.debug && console.log('increase selected event day; arrow key:', character);
            this.increaseSelectedEventDay();
        } else {
            this.debug && console.log('other character:', character);

            if (event.getModifierState('CapsLock')) {
                alert('Error: caps lock is on');
            }
        }
    }

    isDuplicatePending() {
        if (this.pendingDuplicate === null) {
            return false;
        } else if (Date.now() - this.pendingDuplicateTime > this.keystrokeDelay) {
            return false;
        } else {
            return true;
        }
    }

    waitUntilOnEventEditPage() {
        this.debug && console.log('waiting until on edit event page');
        return new Promise((resolve, reject) => {
            Promise.all([
                // Avoid checking if on edit event page using the url match
                // method as the url isn't reliably updated and will show the
                // previous url (e.g. /calendar/u/0/r/customweek/[...]) even
                // when the edit page is being shown.
                waitUntilElementExists('[aria-label="Start date"]'),
                waitUntilElementExists('[aria-label="End date"]'),
                waitUntilElementExists('[aria-label="Title"]'),
            ]).then(([startDateInput, endDateInput, eventTitleInput]) => {
                this.debug && console.log('now on edit event page');
                resolve([startDateInput, endDateInput, eventTitleInput]);
            });
        });
    }

    doCharacterAction(character) {
        this.debug && console.group('doCharacterAction');
        this.debug && console.log('character:', character);

        // Handle button click (e.g. for buttons *, -, 0, 1, 2, 3, 4, 5, 6, 7,
        // 8, 9, a, d, n, o, x).
        var label = character;
        var action = this.LABEL_AND_CHAR_TO_ACTION[character];
        var eventTitlePrefix = this.BUTTON_LABEL_TO_EVENT_TITLE_PREFIX[label];
        var autoClickEditRecurringEventDialogOptionThisEvent = true;
        var autoClickAreYouSureChangesOnlyReflectedOnOwnCalendarOptionOk = true;
        this.updateCalendarEventTitle(
            label,
            action,
            eventTitlePrefix,
            autoClickEditRecurringEventDialogOptionThisEvent,
            autoClickAreYouSureChangesOnlyReflectedOnOwnCalendarOptionOk,
        );

        this.debug && console.log('doCharacterAction done');
        this.debug && console.groupEnd();
    }

    // TODO: Make this a promise.
    updateCalendarEventTitle(
        label, // from "data-label" (index 0; 0, 1, ..., 6, 7, 8, 9).
        action, // from "data-action" (index 1; toggle-prefix, mark-completed, etc.).
        eventTitlePrefix, // e.g. "2." for label 2.
        autoClickEditRecurringEventDialogOptionThisEvent = false,
        autoClickAreYouSureChangesOnlyReflectedOnOwnCalendarOptionOk = false,
    ) {
        this.debug && console.group('updateCalendarEventTitle');
        this.debug && console.log('label: "%s"', label);
        this.debug && console.log('action: "%s"', action);
        this.debug && console.log('eventTitlePrefix: "%s"', eventTitlePrefix);
        this.debug &&
            console.log(
                'autoClickEditRecurringEventDialogOptionThisEvent:',
                autoClickEditRecurringEventDialogOptionThisEvent,
            );
        this.debug &&
            console.log(
                'autoClickAreYouSureChangesOnlyReflectedOnOwnCalendarOptionOk:',
                autoClickAreYouSureChangesOnlyReflectedOnOwnCalendarOptionOk,
            );

        // For certain actions, automatically click the [OK] button when the
        // "This event" option is selected in the "Edit recurring event" dialog.
        // This will save the event changes for the individual recurring event
        // without affecting other recurring events in the series. Without this,
        // the modal will appear and everything is on pause until the modal is
        // acted upon.
        if (
            ['mark-completed', 'remove-prefix', 'toggle-prefix'].includes(action) &&
            !autoClickEditRecurringEventDialogOptionThisEvent
        ) {
            autoClickEditRecurringEventDialogOptionThisEvent = true;
            this.debug &&
                console.log(
                    'autoClickEditRecurringEventDialogOptionThisEvent is now:',
                    autoClickEditRecurringEventDialogOptionThisEvent,
                );
        }

        this.clickEventBubbleEditButton()
            .then(() => this.waitUntilOnEventEditPage())
            .then(([startDateInput, endDateInput, eventTitleInput]) => {
                var eventCompleted = this.COMPLETED_EVENT_TITLE_PREFIXES.includes(eventTitlePrefix);
                this.debug && console.log('eventCompleted:', eventCompleted);

                var originalCalendarEventTitle = eventTitleInput.value;
                this.debug && console.log('originalCalendarEventTitle:', originalCalendarEventTitle);

                // Format event date as a date or a date range.
                var eventDate;
                if (endDateInput.value !== startDateInput.value) {
                    eventDate = startDateInput.value + ' - ' + endDateInput.value;
                } else {
                    eventDate = startDateInput.value;
                }
                this.debug && console.log('eventDate:', eventDate);

                var date = new Date();
                var newCalendarEventTitle = this.getNewEventTitle(
                    originalCalendarEventTitle,
                    action,
                    eventTitlePrefix,
                    eventCompleted,
                    eventDate,
                    date,
                );

                // Update calendar event.
                Promise.resolve()
                    .then(() => setInputValue(eventTitleInput, newCalendarEventTitle))
                    .then(() => this.eventPageClickSaveButton())
                    .then(() =>
                        this.waitUntilOnCustomWeekPage(
                            autoClickEditRecurringEventDialogOptionThisEvent,
                            autoClickAreYouSureChangesOnlyReflectedOnOwnCalendarOptionOk,
                        ),
                    )
                    .then(() => {
                        this.debug && console.log('updateCalendarEventTitle done');
                        this.debug && console.groupEnd();
                    });
            });
    }

    handleButtonClick(event) {
        // console.log('target:', event.target);
        var action = event.target.getAttribute('data-action');
        if (action !== null) {
            var button = event.target;
            this.debug && console.log('button:', button);

            var buttonLabel = button.getAttribute('data-label');
            var eventTitlePrefix = this.BUTTON_LABEL_TO_EVENT_TITLE_PREFIX[buttonLabel];
            this.updateCalendarEventTitle(buttonLabel, action, eventTitlePrefix);
        }
    }

    handleClick(event) {
        this.lookForEventBubble();
        this.handleButtonClick(event);
    }

    handleMouseMove(event) {
        clearInterval(this.handleMouseMoveInterval);
        this.handleMouseMoveInterval = setTimeout(() => {
            this.lookForEventBubble();
        }, 100);
    }

    addEventListeners() {
        if (this.env === PROD_ENV) {
            /*
            document.addEventListener('click', (event) => {
                this.handleClick(event);
            }, false);
            */

            document.addEventListener(
                'keydown',
                (event) => {
                    this.handleKeyEvent(event);
                },
                false,
            );

            /*
            document.addEventListener('mousemove', (event) => {
                this.handleMouseMove(event);
            });
            */
        }
    }

    keepCurrentSelectorsUpdated() {
        this.debug && console.info('keepCurrentSelectorsUpdated');

        if (this.env !== PROD_ENV) {
            return;
        }

        // Highlight as soon as the calendar renders. Give up eventually, since the page may open on dates without today.
        waitUntilElementExists(CURRENT_DATE_SELECTOR, document, 15000).then(() => {
            this.highlightCurrentDate();
        });

        // Keep checking, since paging the calendar replaces the highlighted cell.
        setInterval(() => {
            this.highlightCurrentDate();
        }, 3000);
    }

    highlightCurrentDate() {
        var currentDateNode = document.querySelector(CURRENT_DATE_SELECTOR);
        if (currentDateNode && currentDateNode !== this.currentDateNode) {
            this.currentDateNode && this.currentDateNode.classList.remove('_gcw-current-date');
            this.currentDateNode = currentDateNode.parentNode;
            this.currentDateNode.classList.add('_gcw-current-date');
        }
    }

    addOneDayToDate(dateObj) {
        dateObj.setDate(dateObj.getDate() + 1);
        return dateObj;
    }

    subtractOneDayToDate(dateObj) {
        dateObj.setDate(dateObj.getDate() - 1);
        return dateObj;
    }

    getDayFormatted(dateObj) {
        var dayFormatted = [
            dateObj.getFullYear(),
            [
                (parseInt(dateObj.getMonth().toString()) + 1).length === 1 ? '0' : '',
                parseInt(dateObj.getMonth().toString()) + 1,
            ].join(''),
            [dateObj.getDate().toString().length === 1 ? '0' : '', dateObj.getDate().toString()].join(''),
        ].join('-');
        this.debug && console.log('dayFormatted:', dayFormatted);
        return dayFormatted;
    }

    getNextDayFormatted(dateObj) {
        this.debug && console.info('getNextDayFormatted:', dateObj);
        var nextDay = this.addOneDayToDate(dateObj);
        var nextDayFormatted = this.getDayFormatted(nextDay);
        this.debug && console.log('nextDayFormatted:', nextDayFormatted);
        return nextDayFormatted;
    }

    getPreviousDayFormatted(dateObj) {
        this.debug && console.info('getPreviousDayFormatted:', dateObj);
        var previousDay = this.subtractOneDayToDate(dateObj);
        var previousFormatted = this.getDayFormatted(previousDay);
        this.debug && console.log('previousFormatted:', previousFormatted);
        return previousFormatted;
    }

    decreaseSelectedEventDay() {
        this.debug && console.group('decreaseSelectedEventDay');
        this.changeSelectedEventDay('decrease');
        this.debug && console.groupEnd();
    }

    increaseSelectedEventDay() {
        this.debug && console.group('increaseSelectedEventDay');
        this.changeSelectedEventDay('increase');
        this.debug && console.groupEnd();
    }

    changeSelectedEventDay(direction) {
        this.debug && console.group('changeSelectedEventDay:', direction);
        this.clickEventBubbleEditButton().then(() => this.changeEditPageEventDay(direction));

        this.debug && console.groupEnd();
    }

    changeEditPageEventDay(direction) {
        this.debug && console.group('changeEditPageEventDay:', direction);
        this.waitUntilOnEventEditPage().then(([startDateInput, endDateInput, eventTitleInput]) => {
            this.debug && console.log('on event edit page');
            this.debug && console.log('will change selected event day:', direction);

            var fn;
            if (direction === 'decrease') {
                fn = this.getPreviousDayFormatted;
            } else if (direction === 'increase') {
                fn = this.getNextDayFormatted;
            }
            // this.debug && console.log('fn:', fn);

            var startDateInputValue = startDateInput.value;
            this.debug && console.log('startDateInputValue:', startDateInputValue);

            var newStartDateInputValue = fn.call(this, new Date(startDateInputValue));
            this.debug && console.log('newStartDateInputValue:', newStartDateInputValue);

            var endDateInputValue = endDateInput.value;
            this.debug && console.log('endDateInputValue:', endDateInputValue);

            var newEndDateInputValue = fn.call(this, new Date(endDateInputValue));
            this.debug && console.log('newEndDateInputValue:', newEndDateInputValue);

            Promise.resolve()
                .then(() => setInputValue(startDateInput, newStartDateInputValue))
                .then(() => setInputValue(endDateInput, newEndDateInputValue))
                .then(() => eventTitleInput.focus())
                .then(() => {
                    this.debug && console.log('done updating start and end dates');
                    this.eventPageClickSaveButton();
                });
        });

        this.debug && console.groupEnd();
    }

    switchToWeeks(numberOfWeeks) {
        this.debug && console.info('switchToWeeks');
        this.debug && console.log('numberOfWeeks:', numberOfWeeks);

        waitUntilElementExists('button[aria-label="Settings menu"]').then((settingsMenuButton) => {
            settingsMenuButton.click();

            waitUntilElementExists('ul[aria-label="Settings menu"]').then((settingsMenu) => {
                this.debug && console.log('settingsMenu:', settingsMenu);
                var settingsMenuItems = Array.from(settingsMenu.querySelectorAll('[role="menuitem"]')).filter(
                    (item) => {
                        return item.innerText === 'Settings';
                    },
                );
                var settingsMenuItem = settingsMenuItems[0];
                this.debug && console.log('settingsMenuItem:', settingsMenuItem);

                triggerMouseEvent(settingsMenuItem, 'mousedown');
                triggerMouseEvent(settingsMenuItem, 'mouseup');
                this.debug && console.log('clicked settingsMenuItem');

                waitUntilElementExists('[aria-label="Set custom view"]').then((setCustomViewListbox) => {
                    this.debug && console.log('setCustomViewListbox:', setCustomViewListbox);

                    var selectedSetCustomViewListbox = setCustomViewListbox.querySelector('[aria-selected="true"]');
                    selectedSetCustomViewListbox.click();

                    waitMilliseconds(500).then(() => {
                        var setCustomViewListboxTwoWeeks = setCustomViewListbox.querySelector(
                            '[aria-label="2 weeks"][role="option"]',
                        );
                        var setCustomViewListboxThreeWeeks = setCustomViewListbox.querySelector(
                            '[aria-label="3 weeks"][role="option"]',
                        );
                        var setCustomViewListboxFourWeeks = setCustomViewListbox.querySelector(
                            '[aria-label="4 weeks"][role="option"]',
                        );

                        if (numberOfWeeks === 2) {
                            setCustomViewListboxTwoWeeks.click();
                            this.debug && console.log('2 weeks clicked');
                        } else if (numberOfWeeks === 3) {
                            setCustomViewListboxThreeWeeks.click();
                            this.debug && console.log('3 weeks clicked');
                        } else if (numberOfWeeks === 4) {
                            setCustomViewListboxFourWeeks.click();
                            this.debug && console.log('4 weeks clicked');
                        } else {
                            this.debug && console.log('unexpected number of weeks');
                            return;
                        }

                        waitMilliseconds(500).then(() => {
                            var goBackButton = document.querySelector('[aria-label="Go back"]');
                            goBackButton.click();
                            this.debug && console.log('goBackButton clicked');
                        });
                    });
                });
            });
        });
    }

    addCustomViewSwitcher() {
        // Add buttons to switch number of weeks displayed in custom view.
        this.debug && console.info('addCustomViewSwitcher');

        if (this.env !== PROD_ENV) {
            return;
        }

        var customViewSwitcherContainer = document.createElement('div');
        customViewSwitcherContainer.classList.add('_gcw-custom-view-switcher');

        var switchToTwoWeeks = document.createElement('a');
        switchToTwoWeeks.innerText = '2 weeks';
        switchToTwoWeeks.onclick = (event) => {
            this.debug && console.log('switchToTwoWeeks clicked');
            event.preventDefault();
            this.switchToWeeks(2);
        };

        var switchToThreeWeeks = document.createElement('a');
        switchToThreeWeeks.innerText = '3 weeks';
        switchToThreeWeeks.onclick = (event) => {
            this.debug && console.log('switchToThreeWeeks clicked');
            event.preventDefault();
            this.switchToWeeks(3);
        };

        var switchToFourWeeks = document.createElement('a');
        switchToFourWeeks.innerText = '4 weeks';
        switchToFourWeeks.onclick = (event) => {
            this.debug && console.log('switchToFourWeeks clicked');
            event.preventDefault();
            this.switchToWeeks(4);
        };

        customViewSwitcherContainer.appendChild(switchToTwoWeeks);
        customViewSwitcherContainer.appendChild(switchToThreeWeeks);
        customViewSwitcherContainer.appendChild(switchToFourWeeks);
        this.debug && console.log('customViewSwitcherContainer:', customViewSwitcherContainer);
        document.body.appendChild(customViewSwitcherContainer);
    }
}

if (typeof window === 'undefined') {
    module.exports = GoogleCalendarWorkflow;
} else {
    new GoogleCalendarWorkflow({
        'debug': DEBUG,
        'env': PROD_ENV,
    });
}
