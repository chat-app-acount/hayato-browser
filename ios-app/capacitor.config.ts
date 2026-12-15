import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.hayato.browser',
  appName: 'Hayato Browser',
  webDir: 'www',
  backgroundColor: '#10141c',
  ios: {
    contentInset: 'never',
    limitsNavigationsToAppBoundDomains: false,
  },
};

export default config;
