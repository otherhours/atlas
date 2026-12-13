# Primer for Atlas

This directory pins [Otherhours Primer](https://gitlab.com/otherhours/primer/-/tree/47376db92f1b087bdf8859e6ae7c62b4797aefa4)
at `47376db92f1b087bdf8859e6ae7c62b4797aefa4` (0.4.0-dev.0). It uses
the React registry with Atlas’s existing React 19 and Vite dependencies.

- `foundation.css` follows the React foundation in `scripts/registry/build.mjs`.
  It includes scoped tokens, type, shared controls, React controls and workspace
  styles. The only change to the generated foundation is the Geist URL.
- `Geist-Variable.woff2` is the same file as in Primer’s `assets/fonts`.
  Vite emits it as a same-origin asset to comply with the Atlas content security policy.
- `button.tsx`, `input.tsx` and `select.tsx` come from `registry/ui/`. The
  client-only Vite build omits the React Server Components directive in Button.

When updating, copy the React foundation and controls from one reviewed
revision. Replace the embedded font URL with `./Geist-Variable.woff2`, copy
the matching font, and retain the MIT and SIL Open Font licenses here and in
the distributed third-party notices. Load the foundation once before Atlas
styles, set `data-primer-theme` on the document root and keep the `primer`
class on the body for portal content.
