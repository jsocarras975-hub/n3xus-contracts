# N3xUs Contracts — Mobile

Native Expo / React Native app for the N3xUs Contracts e-signer.
Admin-only: log in with the admin password, see envelopes, create/send
new ones (built-in agreement or uploaded PDF), and view audit timelines.
Clients still sign in the browser via the emailed link.

API base defaults to `https://n3xus-contracts.vercel.app`; override with
`EXPO_PUBLIC_API_URL` (e.g. in `mobile/.env`) for local/staging servers.
Auth: `POST /api/login` returns a token stored in SecureStore and sent as
`Authorization: Bearer …`. A 401 anywhere returns you to the login screen.

## Run in Expo Go (fastest check)

```bash
cd mobile
npm install
npx expo start
```

Scan the QR code with Expo Go (Android) or the Camera app (iOS).
Note: Expo Go is fine for development, but a real installable build
should use EAS (below) — push notifications and store distribution
require a development/production build, not Expo Go.

## EAS builds

One-time: `npm i -g eas-cli`, `eas login` (free Expo account), then
`eas init` in this folder to link the project (writes the EAS project ID
into app.json — commit that).

```bash
# Android APK you can install directly / share internally:
eas build --platform android --profile preview

# Android production bundle for Google Play:
eas build --platform android --profile production

# iOS (requires Apple Developer Program, $99/yr):
eas build --platform ios --profile preview
eas build --platform ios --profile production
```

Profiles live in `eas.json`: `development` (dev client + APK),
`preview` (internal-distribution APK), `production` (Play Store AAB /
App Store build, auto-incrementing version).

## Store accounts

- **Google Play**: one-time $25 developer registration. Production
  builds are `.aab`; submit with `eas submit --platform android`.
  New personal accounts must run a closed test (12+ testers, 14 days)
  before production release — plan for that lead time.
- **Apple App Store**: Apple Developer Program, $99/year. TestFlight
  for internal testing; submit with `eas submit --platform ios`.
  Because this is a single-operator admin app, expect App Review to ask
  for a demo login — provide the admin password in the review notes or
  be ready to explain it's an internal tool (unlisted distribution is
  an option).

## Verify locally

```bash
npm run typecheck
npx expo export --platform android   # JS bundle smoke test, no device needed
npx expo-doctor                      # config/dependency health check
```
