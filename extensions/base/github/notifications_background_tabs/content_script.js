// Open each notification on GitHub's notifications page in a background tab, so the list stays put while a review queue gets opened.
// Match the row's own link only, so the row's other buttons (Done, Unsubscribe, Save) keep working.
openClicksInBackgroundTabs('.js-notifications-list-item a.notification-list-item-link', 'p.markdown-title');
