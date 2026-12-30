import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Android app wrapper for the AI Reminder web app.
 *
 * The app loads the live site, so it shares the same login, data and API
 * as the website. Updates to the website show up in the app at once.
 */
const config: CapacitorConfig = {
  appId: 'com.synergysolutions.aireminder',
  appName: 'AI Reminder',
  webDir: 'dist',
  server: {
    url: 'https://aireminder.synergysolutionsagency.workers.dev',
    androidScheme: 'https',
    cleartext: false,
  },
};

export default config;
