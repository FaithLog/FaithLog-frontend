const {withAppDelegate} = require('@expo/config-plugins');

module.exports = function withIosFirebaseInitialization(config) {
  return withAppDelegate(config, (config) => {
    const appDelegate = config.modResults;
    if (appDelegate.language !== 'swift' || appDelegate.contents.includes('FirebaseApp.configure()')) {
      return config;
    }

    // Expo SDK 58 starts React Native in SceneDelegate, so the Firebase plugin's
    // factory.startReactNative anchor is absent from AppDelegate.
    const launchMethod = /(didFinishLaunchingWithOptions launchOptions:[^\n]*\n[ \t]*\) -> Bool \{)/;
    if (!launchMethod.test(appDelegate.contents)) {
      throw new Error('Could not locate the iOS app launch method for Firebase initialization.');
    }
    appDelegate.contents = appDelegate.contents.replace(
      launchMethod,
      '$1\n    if FirebaseApp.app() == nil {\n      FirebaseApp.configure()\n    }',
    );
    return config;
  });
};
