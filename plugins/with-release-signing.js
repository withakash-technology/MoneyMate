// Expo config plugin: sign release builds with OUR keystore, never the
// debug one that `expo prebuild` generates (its password is the public string
// "android", so anyone could sign an "update" that Android would accept).
//
// The keystore and its passwords are never committed. They are read from
// gradle properties (put them in ~/.gradle/gradle.properties) or from
// environment variables:
//
//   MONEYMATE_UPLOAD_STORE_FILE      absolute path to the .jks file
//   MONEYMATE_UPLOAD_STORE_PASSWORD
//   MONEYMATE_UPLOAD_KEY_ALIAS
//   MONEYMATE_UPLOAD_KEY_PASSWORD
//
// A release build (assembleRelease / bundleRelease) FAILS with a clear
// message when any of them is missing, so a debug-signed release can no
// longer be produced by accident. Debug builds are unaffected.

const { withAppBuildGradle } = require('@expo/config-plugins');

const MARKER = 'MONEYMATE_UPLOAD_STORE_FILE';

const PROPS_BLOCK = `
// --- MoneyMate release signing (plugins/with-release-signing.js) ---
def mmProp = { String name -> (findProperty(name) ?: System.getenv(name)) }
def mmStoreFile = mmProp('MONEYMATE_UPLOAD_STORE_FILE')
def mmStorePassword = mmProp('MONEYMATE_UPLOAD_STORE_PASSWORD')
def mmKeyAlias = mmProp('MONEYMATE_UPLOAD_KEY_ALIAS')
def mmKeyPassword = mmProp('MONEYMATE_UPLOAD_KEY_PASSWORD')
def mmSigningReady = mmStoreFile && mmStorePassword && mmKeyAlias && mmKeyPassword

gradle.taskGraph.whenReady { graph ->
    def releaseBuild = graph.allTasks.any {
        def n = it.name.toLowerCase()
        n.startsWith('assemblerelease') || n.startsWith('bundlerelease') || n.startsWith('packagerelease')
    }
    if (releaseBuild && !mmSigningReady) {
        throw new GradleException(
            'Release signing is not configured. Set MONEYMATE_UPLOAD_STORE_FILE, ' +
            'MONEYMATE_UPLOAD_STORE_PASSWORD, MONEYMATE_UPLOAD_KEY_ALIAS and ' +
            'MONEYMATE_UPLOAD_KEY_PASSWORD in ~/.gradle/gradle.properties (or the environment). ' +
            'Release builds are never signed with the debug key.')
    }
}
// --- end MoneyMate release signing ---
`;

const RELEASE_SIGNING_CONFIG = `
        release {
            if (mmSigningReady) {
                storeFile file(mmStoreFile)
                storePassword mmStorePassword
                keyAlias mmKeyAlias
                keyPassword mmKeyPassword
            }
        }`;

// Pure string transform, exported so it can be tested without running prebuild.
const applyReleaseSigning = (gradle) => {
  if (gradle.includes(MARKER)) return gradle; // idempotent

  let out = gradle;

  // 1. The property-reading block goes in front of `android {`.
  out = out.replace(/^android\s*\{/m, (m) => `${PROPS_BLOCK}\n${m}`);

  // 2. A `release` signing config next to the generated `debug` one.
  out = out.replace(/signingConfigs\s*\{/, (m) => `${m}${RELEASE_SIGNING_CONFIG}`);

  // 3. buildTypes.release must use it instead of the debug config.
  out = out.replace(
    /(buildTypes\s*\{[\s\S]*?release\s*\{[^}]*?)signingConfig\s+signingConfigs\.debug/,
    '$1signingConfig signingConfigs.release'
  );

  return out;
};

const withReleaseSigning = (config) =>
  withAppBuildGradle(config, (cfg) => {
    cfg.modResults.contents = applyReleaseSigning(cfg.modResults.contents);
    return cfg;
  });

module.exports = withReleaseSigning;
module.exports.applyReleaseSigning = applyReleaseSigning;
