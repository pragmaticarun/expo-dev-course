---
title: Authentication & protected routes
part: Part 2 · Building the app
duration: 60 min
summary: Model a session, keep the splash screen up while it loads, gate routes with Stack.Protected, and sign users in with OAuth, Apple and biometrics.
objectives: Build a session provider backed by SecureStore | Gate screens with protected routes and an anchor | Implement OAuth 2.0 + PKCE with expo-auth-session | Add Sign in with Apple and a biometric lock
---

## How auth works in a mobile app

The shape is almost always the same:

1. The user proves who they are — password, magic link, OAuth provider, passkey.
2. Your backend issues a **short-lived access token** and a **long-lived refresh token**.
3. The app stores tokens in **SecureStore**, sends the access token with each API request, and refreshes it when it expires.
4. The UI switches between a signed-out area and a signed-in area based on whether a session exists.

The app is a **public client**: it can't keep a secret (anyone can decompile it). So never embed OAuth client secrets, and always use **PKCE** for OAuth flows.

:::tip Use a provider unless auth is your product
Clerk, Supabase Auth, Firebase Auth, Auth0, Better Auth, Cognito and others all have Expo SDKs or guides. They give you email codes, social login, passkeys, MFA and account recovery that would take months to build well. The patterns in this module — session context, protected routes, SecureStore — are the same regardless.
:::

## A session provider

Start with a context that exposes the session and loading state. Persist with SecureStore on native and `localStorage` on web:

```ts src/lib/secure-storage.ts
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export async function getItem(key: string) {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(key) ?? null;
  return SecureStore.getItemAsync(key);
}

export async function setItem(key: string, value: string | null) {
  if (Platform.OS === 'web') {
    value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value);
    return;
  }
  if (value === null) await SecureStore.deleteItemAsync(key);
  else await SecureStore.setItemAsync(key, value);
}
```

```tsx src/lib/session.tsx
import { createContext, use, useCallback, useEffect, useState, type PropsWithChildren } from 'react';
import { getItem, setItem } from './secure-storage';

type Session = { accessToken: string; refreshToken?: string };
type Ctx = {
  session: Session | null;
  isLoading: boolean;
  signIn: (s: Session) => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<Ctx | null>(null);

export function useSession() {
  const ctx = use(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setLoading] = useState(true);

  useEffect(() => {
    getItem('session')
      .then((raw) => setSession(raw ? JSON.parse(raw) : null))
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback(async (s: Session) => {
    await setItem('session', JSON.stringify(s));
    setSession(s);
  }, []);

  const signOut = useCallback(async () => {
    await setItem('session', null);
    setSession(null);
  }, []);

  return <SessionContext value={{ session, isLoading, signIn, signOut }}>{children}</SessionContext>;
}
```

(`use(Context)` and `<Context value>` are React 19 APIs; `useContext` and `<Context.Provider>` still work.)

## Keep the splash screen up while loading

Reading SecureStore is async. Without care, users see a flash of the sign-in screen before the session loads. Hold the native splash screen until you know:

```tsx src/components/splash-controller.tsx
import { SplashScreen } from 'expo-router';
import { useSession } from '@/lib/session';

SplashScreen.preventAutoHideAsync();

export function SplashController() {
  const { isLoading } = useSession();
  if (!isLoading) SplashScreen.hide();
  return null;
}
```

## Protecting routes

Structure the app as a public area and a protected area:

```text
src/app/
├── _layout.tsx        → providers + guarded Stack
├── sign-in.tsx        → only when signed out
└── (app)/             → only when signed in
    ├── _layout.tsx
    └── (tabs)/…
```

```tsx src/app/_layout.tsx
import { Stack } from 'expo-router';
import { SessionProvider, useSession } from '@/lib/session';
import { SplashController } from '@/components/splash-controller';

export default function RootLayout() {
  return (
    <SessionProvider>
      <SplashController />
      <RootNavigator />
    </SessionProvider>
  );
}

function RootNavigator() {
  const { session } = useSession();
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  );
}
```

When `session` flips, the guards change and Expo Router moves the user to the first available screen — no manual `router.replace` needed on sign-out. Deep links into protected screens while signed out land on sign-in instead. You can nest `Stack.Protected` (e.g. an admin area inside the app) and use it with tabs as well.

:::warn Client-side guards are UX, not security
Protected routes stop *navigation*. They don't protect *data*. Every API call must be authorised on the server by validating the token. Treat anything in the app bundle as visible to attackers.
:::

## OAuth 2.0 with PKCE

`expo-auth-session` implements the OAuth/OIDC authorization-code flow with PKCE, opening the provider's login page in a secure system browser session (`expo-web-browser`), and receiving the redirect via your app's scheme.

```sh
npx expo install expo-auth-session expo-web-browser expo-crypto
```

```tsx src/app/sign-in.tsx
import * as WebBrowser from 'expo-web-browser';
import { exchangeCodeAsync, makeRedirectUri, useAuthRequest, useAutoDiscovery } from 'expo-auth-session';
import { useEffect } from 'react';
import { Button, View } from 'react-native';
import { useSession } from '@/lib/session';

WebBrowser.maybeCompleteAuthSession(); // needed for web redirects

const CLIENT_ID = process.env.EXPO_PUBLIC_OAUTH_CLIENT_ID!; // public by design — no secret
const ISSUER = 'https://auth.fieldnotes.dev';

export default function SignIn() {
  const { signIn } = useSession();
  const discovery = useAutoDiscovery(ISSUER);
  const redirectUri = makeRedirectUri({ scheme: 'fieldnotes', path: 'auth' });

  const [request, response, promptAsync] = useAuthRequest(
    { clientId: CLIENT_ID, redirectUri, scopes: ['openid', 'profile', 'email', 'offline_access'] },
    discovery
  );

  useEffect(() => {
    if (response?.type !== 'success' || !discovery || !request?.codeVerifier) return;
    exchangeCodeAsync(
      { clientId: CLIENT_ID, code: response.params.code, redirectUri, extraParams: { code_verifier: request.codeVerifier } },
      discovery
    ).then((t) => signIn({ accessToken: t.accessToken, refreshToken: t.refreshToken }));
  }, [response]);

  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
      <Button title="Continue" disabled={!request} onPress={() => promptAsync()} />
    </View>
  );
}
```

Register the redirect URI (`fieldnotes://auth`) with your provider. For production, prefer **universal links / App Links** as redirect URIs where the provider supports it — custom schemes can be claimed by other apps.

## Sign in with Apple

If your iOS app offers third-party social login, Apple's App Review guidelines generally require an equivalent privacy-focused option such as **Sign in with Apple**. With `expo-apple-authentication`, set `"ios": { "usesAppleSignIn": true }` in app config, then:

```tsx
import * as AppleAuthentication from 'expo-apple-authentication';

<AppleAuthentication.AppleAuthenticationButton
  buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
  buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
  cornerRadius={12}
  style={{ height: 48 }}
  onPress={async () => {
    const cred = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });
    // Send cred.identityToken to your backend to verify and create a session
  }}
/>
```

Apple only returns the user's name and email **the first time** they authorise your app — store them server-side immediately. This requires a development build with the capability enabled.

## Token refresh

Access tokens expire. Centralise refresh logic in your API client so screens never think about it:

```ts
async function authedFetch(input: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const s = await getSession();
  const res = await fetch(input, { ...init, headers: { ...init.headers, Authorization: `Bearer ${s?.accessToken}` } });
  if (res.status === 401 && retry && s?.refreshToken) {
    const fresh = await refreshTokens(s.refreshToken); // single-flight: share one in-progress refresh
    await saveSession(fresh);
    return authedFetch(input, init, false);
  }
  return res;
}
```

Make refresh **single-flight** (one refresh promise shared by concurrent requests) or you'll race and invalidate your own tokens. If refresh fails, sign the user out.

## A biometric lock

For apps holding private data — like a journal — offer an optional Face ID / fingerprint lock with `expo-local-authentication`:

```ts
import * as LocalAuthentication from 'expo-local-authentication';

export async function unlock() {
  const available = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
  if (!available) return true;
  const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Field Notes' });
  return result.success;
}
```

Add `"NSFaceIDUsageDescription"` via the module's config plugin option (`faceIDPermission`). Trigger the lock on cold start and when returning from background after a few minutes (use `AppState`).

:::exercise Add accounts to Field Notes
1. Implement `SessionProvider`, `SplashController` and the protected root layout. Move your tabs into `(app)/`.
2. For now, make `sign-in.tsx` a fake sign-in that calls `signIn({ accessToken: 'dev' })`. Verify that sign-out returns to sign-in automatically and that a deep link to `/note/1` while signed out lands on sign-in.
3. Wire a real OAuth provider (any OIDC-compliant one: Auth0, Okta, Keycloak, Clerk…) using `expo-auth-session`.
4. Add a "Require Face ID" setting that locks the app on launch using `expo-local-authentication`.
5. Stretch: implement single-flight token refresh in your API client.
:::

```quiz
? Why must a mobile OAuth flow use PKCE rather than a client secret?
- PKCE is faster
+ A mobile app is a public client; any embedded secret can be extracted
- Client secrets don't work over HTTPS
- PKCE avoids the need for a redirect URI
= Binaries can be decompiled. PKCE proves the same client that started the flow is finishing it, without a shared secret.

? A signed-in user's session becomes `null`. What happens with `Stack.Protected guard={!!session}` around `(app)`?
+ The protected screens become unavailable and the user is moved to an available screen such as sign-in
- Nothing until the app restarts
- The app crashes because the current route disappeared
- The user stays on the screen but API calls fail
= Guards are reactive. When a guard turns false, Expo Router navigates away from the now-unavailable screens.

? What's the main reason to call `SplashScreen.preventAutoHideAsync()` in an auth flow?
- To speed up app startup
+ To avoid flashing the sign-in screen while the stored session is loading
- It's required for SecureStore to work
- To show an animated logo
= Session loading is async; keeping the splash visible prevents a misleading intermediate screen.

? Are protected routes enough to keep a user's notes private?
- Yes, if every screen is inside `Stack.Protected`
+ No — the server must authorise every request; client guards are only UX
- Yes, on iOS only
- Only if you also enable a biometric lock
= Client-side code can be bypassed. Authorisation belongs on the server.
```
