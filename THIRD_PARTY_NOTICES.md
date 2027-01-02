# Third-party notices

Backers Little Helper is an unofficial, free fan tool. It is not affiliated with, endorsed or
supported by Roberts Space Industries (RSI) or Cloud Imperium Games (CIG). Star Citizen(R),
Squadron 42(R), Roberts Space Industries(R) and Cloud Imperium(R) are trademarks of Cloud Imperium
Rights LLC.

## Licence split

| What | Licence |
| --- | --- |
| Code of this repository | MIT, see [LICENSE](LICENSE) |
| Star Citizen SDK crates (`sc-telemetry-client`, `sc-telemetry-proto`, `sc-field-catalog`), Windows builds | Star Citizen Developer Terms and Licence, see [licenses/starcitizen-sdk/LICENSE](licenses/starcitizen-sdk/LICENSE) and [NOTICE](licenses/starcitizen-sdk/NOTICE) |
| Other Rust and npm dependencies | Their own licences (MIT, Apache-2.0 and similar), see `Cargo.lock` and `package-lock.json` |

RSI's materials are licensed by RSI directly to everyone who receives them; this project does not
sublicense them. The MIT licence of this repository covers only our own code. The SDK licence
limits use of its materials to Star Citizen, and requires that the tools stay free.

Not used: the `assets/` folder of the SDK (game artwork and logos) is not covered by that licence
and is not part of this project.

## Rules this project follows because of the SDK licence

- Free: no fees, advertising, sponsorship, paywalls or paid bundles.
- Independent branding: own name and icon, described as unofficial.
- Star Citizen only.
- The player controls every action. Telemetry only updates displays. The app never calls the SDK
  function that triggers game actions (`TriggerGameAction`), and a test guards that.
- Read only from the player's own game through the local telemetry service. No automation, no
  changes to game files other than the player's own `USER.cfg` settings they choose in the editor.
- Local only: telemetry data stays on the player's PC and is not sent anywhere.
