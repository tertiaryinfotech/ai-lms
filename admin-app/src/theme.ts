// Theme: Light is the default (client request 2026-12-30); System follows the device; Dark is explicit.
// <html data-theme> always holds the resolved value, so CSS only ever reads data-theme.

export type ThemePref = "system" | "light" | "dark";
const KEY = "admin-theme";
const media = window.matchMedia("(prefers-color-scheme: dark)");

export function getThemePref(): ThemePref {
  const v = localStorage.getItem(KEY);
  return v === "light" || v === "system" || v === "dark" ? v : "light";
}

function apply(pref: ThemePref) {
  const resolved = pref === "system" ? (media.matches ? "dark" : "light") : pref;
  document.documentElement.setAttribute("data-theme", resolved);
}

export function setThemePref(pref: ThemePref) {
  localStorage.setItem(KEY, pref);
  apply(pref);
}

export function startTheme() {
  apply(getThemePref());
  media.addEventListener("change", () => {
    if (getThemePref() === "system") apply("system");
  });
}
