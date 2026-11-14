const ci = require('miniprogram-ci');
(async () => {
  const project = new ci.Project({ appid: 'wxd3c4e514f3663caa', type: 'miniProgram', projectPath: require('path').resolve(__dirname, '..'), privateKeyPath: process.argv[2], ignores: ['node_modules/**/*', 'scripts/**/*', 'tests/**/*', 'README.md', 'CHANGELOG.md', '*.key'] });
  await ci.preview({ project, desc: '预览', setting: { es6: true, es7: true, minify: true }, qrcodeFormat: 'image', qrcodeOutputDest: process.argv[3] || 'preview-qrcode.jpg', robot: 1, onProgressUpdate: () => {} });
  console.log('PREVIEW_OK');
})().catch(e => { console.error('PREVIEW_FAILED', e && (e.message || e)); process.exit(1); });
