// Installer variant without any software-update feature. The updater modules are
// omitted from the package and main.cjs degrades to a no-update build.
const pkg = require('./package.json')
module.exports = {
  ...pkg.build,
  artifactName: 'FGO-Bond-Windows-${version}-no-update.${ext}',
  files: [
    'main.cjs', 'preload.cjs', 'query-export.cjs', 'icon.png', 'package.json',
    '!software-update.cjs', '!updater.cjs', '!update-fetch.cjs', '!update-policy.cjs',
  ],
  extraResources: [{ from: '../site-no-update', to: 'site-no-update' }],
}
