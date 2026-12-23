// Only server/admin/dev.mjs sets this flag. The dev proxy also requires loopback and a local capability.
export const localHandoff = import.meta.env.DEV && import.meta.env.VITE_LOCAL_HANDOFF === '1'
  && ['localhost','127.0.0.1'].includes(window.location.hostname)

// Test controls require a separate, explicitly opened QA page.
// API permissions are still checked by the service for each request.
export const qaTools = (import.meta.env.DEV || import.meta.env.VITE_PRESENTATION_DEMO === '1')
  && new URLSearchParams(window.location.search).get('qa') === '1'
