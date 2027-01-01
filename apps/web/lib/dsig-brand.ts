/**
 * Neutral identity for a demonstration without the FODIP logo, whose use is not approved (DEC-008).
 * Only colours, logo and wordmark change. Values come from the public site of DSIG Consulting.
 * `:root:root` wins over the product theme whatever the order of the stylesheets.
 */
const DARK = `
  --bg: #170a33; --surface: #201038; --surface-soft: #2a0f55; --ink: #f5f2fa; --muted: #c0b4d6; --line: #4a3573;
  --green: #c59cf0; --green-strong: #dcc4fa; --green-soft: #33195f; --gold: #e0bd4a;
  --focus-ring: 0 0 0 3px rgba(197, 156, 240, 0.45);`;

export const DSIG_BRAND_CSS = `
:root:root {
  --fodip-primary: #3b1470; --fodip-primary-hover: #2a0f55; --fodip-accent: #7025b5; --fodip-accent-hover: #5c1d97;
  --fodip-gold: #c9a227; --fodip-ivory: #f9f7fc; --fodip-text: #201038; --fodip-green-dark: #3b1470; --fodip-green-light: #a66be0;
  --primary-50: #f5f2fa; --primary-100: #eee7f6; --primary-200: #d9d0ec; --primary-300: #c59cf0; --primary-400: #a66be0;
  --primary-500: #7025b5; --primary-600: #5c1d97; --primary-700: #3b1470; --primary-800: #2a0f55; --primary-900: #170a33;
  --accent-500: #c9a227; --accent-600: #b38f1f; --accent-700: #6f550d;
  --neutral-500: #6a6078; --neutral-700: #453a57; --neutral-900: #201038;
  --surface-soft: #f5f2fa; --muted: #5b5068; --line: #e3d9ee;
  --green-soft: #eee7f6; --focus-ring: 0 0 0 3px rgba(112, 37, 181, 0.32);
}
:root:root[data-theme='dark'] {${DARK} }
@media (prefers-color-scheme: dark) { :root:root:not([data-theme='light']) {${DARK} } }
[data-brand='fodip'] { display: none !important; }
[data-brand='dsig'] { display: inline !important; }
`;
