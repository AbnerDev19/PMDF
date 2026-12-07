// Firebase Web App settings are public configuration, not administrator credentials.
// Refuse a Vercel deployment that would have no working login/database setup.
const required = ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID'];
if (process.env.VERCEL === '1') {
  const missing = required.filter(key => !process.env[key]?.trim());
  if (missing.length) {
    throw new Error(`Configure the Firebase Web App settings in Vercel and redeploy. Missing variable names: ${missing.join(', ')}`);
  }
  if (process.env.VITE_USE_EMULATORS === 'true') {
    throw new Error('VITE_USE_EMULATORS must be false for Vercel deployments.');
  }
}
