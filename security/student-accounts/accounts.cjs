'use strict';
// The invite library lives in the app (web/src/services). This wrapper lets the
// CommonJS tests run that same code with their own Firestore functions.
const fsdk = require('firebase/firestore');

let loading;
const load = () => (loading ??= import('../../web/src/services/studentAccounts.ts'));
const bound = (name) => async (...args) => (await load()).createStudentAccounts(fsdk)[name](...args);
const link = (name) => async (...args) => (await load())[name](...args);

module.exports = Object.fromEntries([
  ...['issueActivationInvite', 'issueRegistrationInvite', 'revokeAccess', 'backfillPhoneIndex', 'activateAccount', 'registerStudent',
    'resetAccess', 'transitionStatus', 'closeSharedAccess', 'eraseAccess']
    .map((name) => [name, bound(name)]),
  ...['accessLink', 'inviteLink', 'registrationLink', 'storedPhone'].map((name) => [name, link(name)]),
]);
