import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.strayy2000.straystudynihongo',
  appName: 'Stray Study Nihongo',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#F3F7FB',
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_launcher',
      iconColor: '#28B5EC',
    },
    StatusBar: {
      overlaysWebView: false,
      backgroundColor: '#F3F7FB',
      style: 'LIGHT',
    },
  },
};

export default config;
