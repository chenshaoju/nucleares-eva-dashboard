const { FusesPlugin } = require('@electron-forge/plugin-fuses');
const { FuseV1Options, FuseVersion } = require('@electron/fuses');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// electron-forge does not build app code for us. Build the Next.js static
// export and place it where src-electron/main.js expects it (nextBuild/).
function buildRenderer() {
  console.log('[forge] building Next.js static export…');
  // Calling npm.cmd directly fails on Windows with EINVAL (Node no longer
  // spawns .cmd files without a shell), so run the local Next CLI with Node.
  execFileSync(process.execPath, [require.resolve('next/dist/bin/next'), 'build'], {
    cwd: __dirname,
    stdio: 'inherit',
  });
  const from = path.join(__dirname, 'out');
  const to = path.join(__dirname, 'src-electron', 'nextBuild');
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true });
  if (!fs.existsSync(path.join(to, 'index.html')) || !fs.existsSync(path.join(to, '_next'))) {
    throw new Error('[forge] static export missing index.html or _next/');
  }
  console.log('[forge] renderer copied to src-electron/nextBuild');
}

module.exports = {
  packagerConfig: {
    asar: true,
    // The project folder also contains local-only workspace material (dev/ and
    // docs/ are excluded from Git via .git/info/exclude), plus the build output.
    // Never package those into the Electron app.
    ignore: [/^\/dev($|\/)/, /^\/docs($|\/)/, /^\/out($|\/)/],
  },
  rebuildConfig: {},
  hooks: {
    generateAssets: async () => buildRenderer(),
  },
  makers: [
    {
      name: "./tools/forge-maker-portable.mjs",
      config: {
        artifactName: "nucleares-dashboard ${version}.${ext}",
      },
    },
  ],
  plugins: [
    {
      name: '@electron-forge/plugin-auto-unpack-natives',
      config: {},
    },
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: false,
      [FuseV1Options.OnlyLoadAppFromAsar]: false,
    }),
  ],
};
