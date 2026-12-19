import * as Sentry from '@sentry/react';

const SENTRY_DSN =
  import.meta.env.VITE_SENTRY_DSN ||
  'https://4f8eb48cc27c067e44488ff7c4231281@o4512628918124544.ingest.de.sentry.io/4512628929593424';

Sentry.init({
  dsn: SENTRY_DSN,
  environment: import.meta.env.MODE,
  integrations: [
    Sentry.browserTracingIntegration(),
    Sentry.replayIntegration({
      maskAllText: false,
      blockAllMedia: false,
    }),
  ],
  // Sample 100% of traces locally for verification; 10% in production
  tracesSampleRate: import.meta.env.DEV ? 1.0 : 0.1,
  tracePropagationTargets: [/^\//, /^https:\/\/iddgdhxvvnjhimcpydtm\.supabase\.co/],
  // Capture replays for 5% of normal sessions and 100% of sessions where an error occurs
  replaysSessionSampleRate: import.meta.env.DEV ? 0.0 : 0.05,
  replaysOnErrorSampleRate: 1.0,
  ignoreErrors: [
    'ResizeObserver loop',
    'AbortError',
    'The user aborted a request',
  ],
});
