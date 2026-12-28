/**
 * electron-builder afterPack hook:
 * Ensures resources/app-update.yml explicitly includes `verifyUpdateCodeSignature: false`
 * (and has no publisherName override) when win.verifyUpdateCodeSignature is configured as false.
 *
 * Runs AFTER PublishManager writes app-update.yml and BEFORE NSIS packages win-unpacked/.
 */
const fs = require('fs');
const path = require('path');

exports.default = async function afterPackAppUpdate(context) {
  if (context.electronPlatformName !== 'win32') return;

  const verifyOpt = context.packager?.platformSpecificBuildOptions?.verifyUpdateCodeSignature;
  if (verifyOpt !== false) return;

  const resourcesDir = context.packager.getResourcesDir(context.appOutDir);
  const appUpdatePath = path.join(resourcesDir, 'app-update.yml');

  if (!fs.existsSync(appUpdatePath)) {
    throw new Error(`[afterPack] Expected app-update.yml not found at ${appUpdatePath}`);
  }

  let content = fs.readFileSync(appUpdatePath, 'utf8');

  // Ensure no publisherName sneaks in when verifyUpdateCodeSignature is explicitly false
  if (/^\s*publisherName\s*:/m.test(content)) {
    throw new Error(
      `[afterPack] app-update.yml unexpectedly contains publisherName while win.verifyUpdateCodeSignature is false: ${appUpdatePath}`
    );
  }

  if (/^\s*verifyUpdateCodeSignature\s*:/m.test(content)) {
    content = content.replace(
      /^\s*verifyUpdateCodeSignature\s*:.*$/m,
      'verifyUpdateCodeSignature: false'
    );
  } else {
    content = content.replace(/\r?\n?$/, '\nverifyUpdateCodeSignature: false\n');
  }

  fs.writeFileSync(appUpdatePath, content, 'utf8');
  console.log(`[afterPack] Ensured verifyUpdateCodeSignature: false in ${appUpdatePath}`);
};
