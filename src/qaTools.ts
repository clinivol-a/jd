// Test controls require a separate, explicitly opened QA page.
// API permissions are still checked by the service for each request.
export const qaTools = (import.meta.env.DEV || import.meta.env.VITE_PRESENTATION_DEMO === '1')
  && new URLSearchParams(window.location.search).get('qa') === '1'
