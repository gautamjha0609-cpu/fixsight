// Expo config plugin: declares this app as "AR Optional" on Android.
//
// Without this, ARCore still generally works if Google Play Services for AR
// is already installed on the device, but Google's own integration guide
// requires this manifest declaration for correct Play Store behavior
// (auto-install prompts, AR-capable device filtering). It's a no-op on
// devices/builds that don't use AR.
const { withAndroidManifest } = require('expo/config-plugins');

function withArCoreManifest(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    const application = manifest.application?.[0];
    if (!application) return config;

    // <meta-data android:name="com.google.ar.core" android:value="optional" />
    application['meta-data'] = application['meta-data'] || [];
    const hasArCoreMeta = application['meta-data'].some(
      (item) => item.$['android:name'] === 'com.google.ar.core'
    );
    if (!hasArCoreMeta) {
      application['meta-data'].push({
        $: { 'android:name': 'com.google.ar.core', 'android:value': 'optional' },
      });
    }

    // <uses-feature android:name="android.hardware.camera.ar" android:required="false" />
    manifest['uses-feature'] = manifest['uses-feature'] || [];
    const hasArFeature = manifest['uses-feature'].some(
      (item) => item.$['android:name'] === 'android.hardware.camera.ar'
    );
    if (!hasArFeature) {
      manifest['uses-feature'].push({
        $: { 'android:name': 'android.hardware.camera.ar', 'android:required': 'false' },
      });
    }

    return config;
  });
}

module.exports = withArCoreManifest;
