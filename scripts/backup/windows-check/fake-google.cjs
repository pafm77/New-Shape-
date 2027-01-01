'use strict';
// Rehearsal only: sends the New Shape address to the local emulator, database "ensaio".
// Any other address is refused, so nothing can leave the machine.
const path = require('node:path');
const { NEW_SHAPE } = require(path.join(__dirname, '..', 'firestore-backup.cjs'));
const real = `https://firestore.googleapis.com/v1/${NEW_SHAPE.prefix}`;
const local = 'projects/demo-new-shape/databases/ensaio/documents';
const send = global.fetch;
global.fetch = async (input, options) => {
  const url = String(input);
  if (!url.startsWith(`${real}:`)) throw new Error(`unexpected request: ${url}`);
  const response = await send(`http://127.0.0.1:8085/v1/${local}${url.slice(real.length)}`,
    { ...options, headers: { ...options.headers, Authorization: 'Bearer owner' } });
  return new Response((await response.text()).replaceAll(local, NEW_SHAPE.prefix), { status: response.status });
};
