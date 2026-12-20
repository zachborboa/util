// Usage:
//   $ node ./content_script_test.js

'use strict';

var GoogleCalendarWorkflow = require('./google_calendar_move_to_date.js');

const DEBUG = true;

const TEST_ENV = 'TEST';
const PROD_ENV = 'PROD';

var allTestsPass = true;

var worflow = new GoogleCalendarWorkflow({
    'debug': DEBUG,
    'env': TEST_ENV,
});

var moveToDateDate = new Date(2022, 0, 1);
var eventDate = 'Jan 10, 2022';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ '- Do thing',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '-',
        /* eventCompleted */ false,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === 'Do thing';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ 'Do thing',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '1.',
        /* eventCompleted */ false,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '1. Do thing';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ '*** 1. Do thing',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '1.',
        /* eventCompleted */ false,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '*** Do thing';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ '*** Do thing',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '1.',
        /* eventCompleted */ false,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '*** 1. Do thing';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ 'Tentative: Do thing',
        /* action */ 'mark-completed',
        /* eventTitlePrefix */ '✓',
        /* eventCompleted */ true,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '✓ Do thing; Jan 1, 2022; event date: Jan 10, 2022';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ '*** ↻ Tentative: Go to a coffee shop for a change of scenery ***',
        /* action */ 'mark-completed',
        /* eventTitlePrefix */ '✓',
        /* eventCompleted */ true,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '✓ *** ↻ Go to a coffee shop for a change of scenery ***; Jan 1, 2022; event date: Jan 10, 2022';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ 'Tentative: Do thing',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '✓',
        /* eventCompleted */ true,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '✓ Do thing; Jan 1, 2022; event date: Jan 10, 2022';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ '~ Pay day (↻)',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '-',
        /* eventCompleted */ false,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '- Pay day (↻)';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ '3. - Do thing',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '-',
        /* eventCompleted */ false,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '- Do thing';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ '*** - Do thing',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '-',
        /* eventCompleted */ false,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '*** Do thing';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ '*** Do thing',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '-',
        /* eventCompleted */ false,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '- Do thing';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ 'Do thing',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '*',
        /* eventCompleted */ false,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '*** Do thing';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ '*** Do thing',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '*',
        /* eventCompleted */ false,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === 'Do thing';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ '1. Do thing',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '*',
        /* eventCompleted */ false,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '*** 1. Do thing';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ '*** 1. Do thing',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '*',
        /* eventCompleted */ false,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '1. Do thing';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ '*** 4. Do thing',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '5.',
        /* eventCompleted */ false,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '*** 5. Do thing';

allTestsPass =
    allTestsPass &&
    worflow.getNewEventTitle(
        /* originalCalendarEventTitle */ '2. Do thing',
        /* action */ 'toggle-prefix',
        /* eventTitlePrefix */ '1.',
        /* eventCompleted */ false,
        /* eventDate */ eventDate,
        /* date */ moveToDateDate,
    ) === '1. Do thing';

console.log('\nallTestsPass:', allTestsPass);
if (!allTestsPass) {
    process.exit(1);
}
