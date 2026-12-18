/**
 * Native: switch immediately. The animated version is web-only
 * (`themeTransition.web.ts`), because it needs the View Transitions API and
 * `react-dom`, neither of which exists in the Android bundle.
 */
export function switchThemeAnimated(apply: () => void, _x?: number, _y?: number): void {
  apply();
}
