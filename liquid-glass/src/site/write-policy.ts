// A page-level no-referrer policy can turn a same-origin write's Origin into
// "null" in Firefox and WebKit. Keep the page URL private, send only the root
// to this origin and never follow a redirect. Callers still own credentials.
export const siteWrite = {
  mode: 'same-origin',
  redirect: 'error',
  referrer: '/',
  referrerPolicy: 'same-origin',
} as const satisfies RequestInit
