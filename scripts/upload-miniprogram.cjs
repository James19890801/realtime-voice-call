#!/usr/bin/env node
// Usage:
//   MP_APPID=wx... MP_PRIVATE_KEY=~/.config/voice-call-miniprogram/private.key \
//   node scripts/upload-miniprogram.cjs 1.0.0 "release note"
// The private key must stay outside the repository.
const ci = require('miniprogram-ci');
const path = require('path');

const appid = process.env.MP_APPID;
const privateKeyPath = process.env.MP_PRIVATE_KEY;
const version = process.argv[2];
const desc = process.argv[3] || version;
if (!appid || !privateKeyPath || !version) {
  console.error('Usage: MP_APPID=wx... MP_PRIVATE_KEY=/secure/private.key node scripts/upload-miniprogram.cjs <version> [desc]');
  process.exit(1);
}
(async () => {
  const project = new ci.Project({
    appid,
    type: 'miniProgram',
    projectPath: path.resolve(__dirname, '..', 'miniprogram'),
    privateKeyPath: path.resolve(privateKeyPath),
    ignores: ['node_modules/**/*']
  });
  await ci.upload({
    project,
    version,
    desc,
    setting: { es6: true, es7: true, minify: true, codeProtect: false },
    onProgressUpdate: info => console.log(JSON.stringify(info))
  });
  console.log('uploaded', version);
})().catch(err => { console.error(err?.message || err); process.exit(1); });
