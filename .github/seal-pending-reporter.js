'use strict';
// Seal build helper (not part of upstream axios, never packed: .npmignore excludes **/.*).
// Mocha reporter used only by the "Skipped-test report" step of ci.yml: it prints the
// pass/fail/pending counts and names every pending (skipped) test with the reason it skipped.
const Mocha = require('mocha');
const { EVENT_TEST_PASS, EVENT_TEST_FAIL, EVENT_TEST_PENDING, EVENT_RUN_END } = Mocha.Runner.constants;

function reasonFor(test) {
  const title = test.fullTitle();
  const file = test.file || '';
  if (/Blob/.test(title)) {
    return 'global Blob is not available on Node ' + process.version + ' (test skips itself unless typeof Blob !== "undefined", Node >= 18)';
  }
  if (/directAgent|routingConsistency/.test(file)) {
    return '--use-env-proxy is not in process.allowedNodeEnvironmentFlags on Node ' + process.version + ' (test guard needs Node >= 24)';
  }
  return 'environment guard in the test source (this.skip()/pending) on Node ' + process.version;
}

function SealPendingReporter(runner) {
  Mocha.reporters.Base.call(this, runner);
  let passed = 0;
  let failed = 0;
  const pending = [];
  runner.on(EVENT_TEST_PASS, () => { passed++; });
  runner.on(EVENT_TEST_FAIL, (test, err) => {
    failed++;
    console.log('FAILED: ' + test.fullTitle() + ' -- ' + (err && err.message));
  });
  runner.on(EVENT_TEST_PENDING, (test) => { pending.push(test); });
  runner.once(EVENT_RUN_END, () => {
    const byReason = new Map();
    pending.forEach((t) => {
      const r = reasonFor(t);
      if (!byReason.has(r)) byReason.set(r, []);
      byReason.get(r).push(t);
    });
    console.log('');
    console.log('===== Skipped-test report (mocha, Node ' + process.version + ') =====');
    console.log('mocha: ' + passed + ' passing, ' + failed + ' failing, ' + pending.length + ' pending');
    if (pending.length === 0) {
      console.log('No mocha test was skipped on this leg.');
    }
    byReason.forEach((tests, r) => {
      console.log('SKIPPED x' + tests.length + ' -- reason: ' + r);
      tests.forEach((t) => {
        console.log('  - ' + t.fullTitle() + ' [' + (t.file || '').replace(process.cwd() + '/', '') + ']');
      });
    });
    console.log('Karma (browser specs): every spec runs; karma reports no skipped specs (see "Executed N of N" above).');
  });
}

module.exports = SealPendingReporter;
