// Cleaned 2026-10-07. See PROGRESS.md "SECURITY INCIDENT".
//
// This file previously contained ~26 KB of obfuscated malware appended after
// the closing brace, padded with ~400 spaces so it sat off-screen. It was
// present from the initial commit (db6c42f). babel.config.js is executed on
// every Metro bundle and every Jest run, which made it an effective
// persistence point.
//
// Keep this file tiny and boring. `scripts/scan-injection.sh` fails if it grows
// past 2048 bytes or gains a long line, and it runs in three places:
//
//   * `.githooks/pre-commit`  -- after `git config core.hooksPath .githooks`
//   * the `supply-chain` workflow -- every branch, every push, plus daily
//   * `scripts/smoke.sh`
//
// NOTE, 29 Oct 2026: the previous version of this comment claimed the hook
// already existed. It did not -- there was no pre-commit hook in any clone --
// and on 21 Oct a second, ~13 KB payload was appended here and force-pushed to
// six branches. If a line like this one ever surprises you, check it:
// `git config core.hooksPath` should print `.githooks`.
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
  };
};
