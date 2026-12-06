const fs = require('fs');
const path = require('path');
const { applyReleaseSigning } = require('../plugins/with-release-signing');

// The shape expo prebuild generates (trimmed).
const GENERATED = `
android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            signingConfig signingConfigs.debug
            minifyEnabled true
        }
    }
}
`;

describe('with-release-signing', () => {
  const out = applyReleaseSigning(GENERATED);

  test('release build type no longer uses the debug key', () => {
    const release = out.slice(out.indexOf('release {', out.indexOf('buildTypes')));
    expect(release).toContain('signingConfig signingConfigs.release');
    expect(release).not.toContain('signingConfigs.debug');
  });

  test('debug build type still uses the debug key', () => {
    expect(out).toMatch(/debug \{\s+signingConfig signingConfigs\.debug/);
  });

  test('release builds fail when the keystore properties are missing', () => {
    expect(out).toContain('GradleException');
    expect(out).toContain('MONEYMATE_UPLOAD_KEY_PASSWORD');
  });

  test('is idempotent', () => {
    expect(applyReleaseSigning(out)).toBe(out);
  });

  test('app.json registers the plugin and blocks storage permissions', () => {
    const app = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app.json'), 'utf8')).expo;
    expect(app.plugins).toContain('./plugins/with-release-signing.js');
    expect(app.android.permissions).toEqual(['NOTIFICATIONS', 'READ_SMS']);
    expect(app.android.blockedPermissions).toEqual(expect.arrayContaining([
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ]));
  });
});
