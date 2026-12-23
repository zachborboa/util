(() => {
    const DEBUG = false;
    const EXT_LOG_PREFIX = 'Gmail Label Collapse :: ';

    DEBUG && console.info(EXT_LOG_PREFIX + 'included');

    function updateGroupLabels() {
        DEBUG && console.group(EXT_LOG_PREFIX + 'updateGroupLabels');

        // Find all siblings after the last entry labeled "Spam".
        var labelsWrapper = document.querySelectorAll('.TK');
        // DEBUG && console.log(EXT_LOG_PREFIX + 'labelsWrapper:', labelsWrapper);

        var customLabelsWrapper = labelsWrapper[labelsWrapper.length - 1];
        DEBUG && console.log(EXT_LOG_PREFIX + 'customLabelsWrapper:', customLabelsWrapper);

        if (!customLabelsWrapper) {
            return;
        }

        var subLabel = customLabelsWrapper.firstChild;
        do {
            DEBUG && console.log(EXT_LOG_PREFIX + 'subLabel:', subLabel);

            var subLabelHasUnreadMessages = /aria-label=".* \d+ unread( expanded)? has menu/.test(subLabel.innerHTML);
            if (subLabelHasUnreadMessages) {
                subLabel.classList.add('_has-unread-messages');
            } else {
                subLabel.classList.remove('_has-unread-messages');
            }

            // Add "is:unread" and "in:inbox" filters to sublabels.
            if (!subLabel.classList.contains('_link-updated')) {
                // Change link
                //   from: https://mail.google.com/mail/u/0/#label/GoogleGroups%2Fhomeowners%40
                //   to:   https://mail.google.com/mail/u/0/#search/label%3Agooglegroups-homeowners%40+is%3Aunread+in%3Ainbox
                var anchor = subLabel.querySelector('a');
                DEBUG && console.log(EXT_LOG_PREFIX + 'anchor:', anchor);

                var groupLabel = anchor.href.match(/#label\/(.*)/)[1]; // "GoogleGroups/financial-planning@"
                DEBUG && console.log(EXT_LOG_PREFIX + 'groupLabel:', groupLabel);

                let newLink =
                    '#search/label%3A' + groupLabel.toLowerCase().replace('/', '-') + '%20is%3Aunread%20in%3Ainbox';
                DEBUG && console.log(EXT_LOG_PREFIX + 'newLink:', newLink);
                anchor.href = newLink;

                anchor.onclick = function () {
                    DEBUG && console.log(EXT_LOG_PREFIX + 'clicked anchor:', anchor);
                    setTimeout(function () {
                        DEBUG && console.log(EXT_LOG_PREFIX + 'going to new link', newLink);
                        window.location = newLink;
                    }, 1000);
                };

                subLabel.classList.add('_link-updated');
            }

            subLabel = subLabel.nextSibling;
        } while (subLabel);

        DEBUG && console.log(EXT_LOG_PREFIX + 'done');
        DEBUG && console.groupEnd();
    }

    setInterval(updateGroupLabels, 1000 * 10);
    updateGroupLabels();
})();
