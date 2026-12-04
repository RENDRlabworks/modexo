# Modexo

## Figma parity

The Figma file is the design source of truth alongside the code:
https://www.figma.com/design/Yk7AI9FepdkJuqoiKRYoxw/Modexo

- **Guide** page: foundations (color, type, spacing, radii) and the rules behind them.
- **Screens** page: every app screen, desktop and phone, in dark and light.

Any change to the UI must also be made in the Figma file, in the same piece of work. That covers visible changes to layout, spacing, color, type, copy, icons, states and components, and token changes in `src/styles.css`.

- Update every affected screen and variant (dark and light, desktop and phone).
- If a change touches a foundation (a token, type style or rule), update the Guide page too.
- A new screen, state or component in the app gets a matching frame in Figma.
- Say in the PR description which Figma frames changed. If a change has no Figma counterpart, say so.
- Do not call UI work done until Figma matches it.
