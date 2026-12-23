'use strict';
// Print only the location and an allowlisted category. In particular, an
// emulator permission error can contain record paths and request fields.
const {basename} = require('node:path');
module.exports = async function* report(source) {
  let passed = 0;
  let failed = 0;
  for await (const {type,data} of source) {
    if (type === 'test:pass') passed++;
    if (type !== 'test:fail') continue;
    failed++;
    const file = basename(data.file || '');
    if (!/^student-(?:access|read)-policy\.test\.cjs$/.test(file)) {
      yield '::error::Synthetic policy runner failed\n';
      continue;
    }
    const error = data.details?.error?.cause;
    const codes = ['permission-denied','invalid-argument','not-found','failed-precondition',
      'unavailable','ERR_ASSERTION','ERR_MODULE_NOT_FOUND','ERR_TEST_FAILURE'];
    const category = codes.includes(error?.code) ? error.code : 'test';
    const locations = (error?.stack || '').split('\n').filter(line=>line.includes(file+':'));
    const row = locations.map(line=>line.split(file+':').pop().match(/^(\d+):/)?.[1])
      .find(line=>line && Number(line)>20) || data.line;
    const location = Number.isSafeInteger(Number(row)) ? ',line='+Number(row) : '';
    yield '::error file=security/'+file+location+'::Synthetic policy '+category+
      ' (case '+Number(data.line)+')\n';
  }
  yield 'Synthetic policy checks passed '+passed+', failed '+failed+'\n';
};
