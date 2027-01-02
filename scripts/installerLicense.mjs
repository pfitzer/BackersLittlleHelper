/**
 * The text the installers show on their licence screen: our MIT licence and the SDK licence.
 *
 * Tauri turns this text file into the RTF of the installer but writes non-ASCII characters as raw
 * bytes, which the installer would show garbled. So the text for the installer is plain ASCII: the
 * few typographic characters are replaced by their plain forms (the text says so). The unmodified
 * licences are installed in the `licenses` folder and shown in Settings > About.
 */
const FOLD = { '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2013': '-', '\u2014': '-', '\u00a3': 'GBP ', '\u00a0': ' ' }

export const toAscii = text => text.replace(/[^\x00-\x7f]/g, char => FOLD[char] ?? '?')

const normalize = text => text.replace(/\r\n/g, '\n').trim()

export function buildInstallerLicense({ mit, sdk }) {
  return (
    `Backers Little Helper - licence and notices
==========================================

Backers Little Helper is an unofficial, free fan tool for Star Citizen. It is not affiliated with,
endorsed or supported by Roberts Space Industries (RSI) or Cloud Imperium Games (CIG). Star
Citizen(R), Squadron 42(R), Roberts Space Industries(R) and Cloud Imperium(R) are trademarks of Cloud
Imperium Rights LLC.

The app is free. It reads data from your own game through the local telemetry service to show HUD
overlays. That data stays on your PC and is not sent anywhere. The app never triggers actions in
the game.

This text has two parts: the licence of the program itself (1) and the licence of the Star Citizen
SDK that the telemetry features of the Windows version use (2). The unmodified texts, the notices and
the licences of all other components are installed in the "licenses" folder next to the program, and
the licence and notice of the SDK are shown in Settings > About. For this screen, typographic
quotation marks and dashes are written as plain ones.


1. Backers Little Helper (MIT licence)
--------------------------------------

${toAscii(normalize(mit))}


2. Star Citizen SDK (Star Citizen Developer Terms and Licence)
--------------------------------------------------------------

RSI's materials are licensed by RSI directly to you; this program does not sublicense them. The
licence text is reproduced from https://github.com/cig-oss/starcitizen-sdk (tag sc-5.0.5).

${toAscii(normalize(sdk))}
`
  )
}
