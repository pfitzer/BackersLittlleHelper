import { getCurrentWindow } from '@tauri-apps/api/window'

/**
 * The id of the HUD this window shows, or null for the normal app window.
 *
 * HUD windows are created by the backend with the label `hud-<id>`. Outside Tauri (browser dev
 * server) `#/hud/<id>` in the URL can be used to look at a HUD.
 */
export function getHudId() {
  try {
    const label = getCurrentWindow().label
    if (typeof label === 'string' && label.startsWith('hud-')) return label.slice(4)
  } catch {
    // not running inside Tauri
  }
  const match = /^#\/hud\/([a-z]+)$/.exec(globalThis.location?.hash ?? '')
  return match ? match[1] : null
}
