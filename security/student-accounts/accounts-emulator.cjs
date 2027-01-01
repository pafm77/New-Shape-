'use strict';
// Sign-in accounts of the local Auth emulator, for the login prototype tests.
// The backup tool has no account code on purpose: Firebase Authentication is
// shared by every app of the project. Copying real accounts is a separate
// operation that is not approved. These functions refuse anything but the emulator.
function emulatorAuth(hostPort, project) {
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(hostPort)) throw new Error('A local emulator address is required');
  return { base: `http://${hostPort}/identitytoolkit.googleapis.com/v1/projects/${project}`, emulator: true };
}

async function call(auth, url, body) {
  if (!auth.emulator) throw new Error('accounts are emulator-only');
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`request-failed ${response.status}`);
  return response.json();
}

async function exportAccounts(auth) {
  const accounts = [];
  let pageToken = '';
  do {
    const page = await call(auth, `${auth.base}/accounts:batchGet?maxResults=500${pageToken ? `&nextPageToken=${encodeURIComponent(pageToken)}` : ''}`);
    accounts.push(...(page.users ?? []));
    pageToken = page.users?.length ? page.nextPageToken : '';
  } while (pageToken);
  return accounts;
}

async function restoreAccounts(auth, accounts) {
  for (let i = 0; i < accounts.length; i += 500) {
    const result = await call(auth, `${auth.base}/accounts:batchCreate`, { users: accounts.slice(i, i + 500) });
    if (result.error?.length) throw new Error(`restore-failed: ${result.error.length} accounts`);
  }
}

module.exports = { emulatorAuth, exportAccounts, restoreAccounts };
