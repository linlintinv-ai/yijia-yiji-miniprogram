const ci = require('miniprogram-ci');
const [,, keyPath, version, desc] = process.argv;
(async () => {
  const project = new ci.Project({
    appid: 'wxd3c4e514f3663caa',
    type: 'miniProgram',
    projectPath: require('path').resolve(__dirname, '..'),
    privateKeyPath: keyPath,
    ignores: ['node_modules/**/*', 'scripts/**/*', 'tests/**/*', 'README.md', 'CHANGELOG.md', '*.key'],
  });
  const res = await ci.upload({
    project, version: version || '0.1.0', desc: desc || '第一版',
    setting: { es6: true, es7: true, minify: true, autoPrefixWXSS: true },
    robot: 1,
    onProgressUpdate: () => {},
  });
  console.log(JSON.stringify(res, null, 2));
})().catch(e => { console.error('UPLOAD_FAILED', e && (e.message || e)); process.exit(1); });
