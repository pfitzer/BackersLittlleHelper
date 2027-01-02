# Backers Little Helper

[![Run Tests](https://github.com/pfitzer/BackersLittlleHelper/actions/workflows/test.yml/badge.svg)](https://github.com/pfitzer/BackersLittlleHelper/actions/workflows/test.yml)

A desktop application built with Tauri 2 and Vue.js for managing Star Citizen game configurations and settings, featuring a sleek RSI-inspired interface.

## Screenshots

### Home Dashboard
![Home Dashboard](docs/start.png)
*Latest Comm-Links from Star Citizen Wiki and live RSI server status*

### Comm-Links
![Comm-Links](docs/commlinks.png)
*Browse the latest Star Citizen Comm-Links with images and descriptions*

### Vehicle Database
![Vehicle Database](docs/vehicles.png)
*Search and view detailed specifications for Star Citizen vehicles*

### Tools & Directory Management
![Tools](docs/tools.png)
*Manage game directories with backup, restore, and cleanup operations*

### Settings
![Settings](docs/settings.png)
*Configure installation and backup directories*

## Features

- **Home Dashboard**:
  - Latest Comm-Links from Star Citizen Wiki API with images
  - Live RSI Server Status from official status feed
  - Beautiful RSI-inspired UI with space-themed background and glowing effects
  - Smart API caching (1 hour for Comm-Links, 30 days for vehicles)
- **Vehicle Database**:
  - Search Star Citizen vehicles with live API integration
  - View detailed vehicle specifications (manufacturer, type, size, crew, dimensions, mass)
  - Browse available shops and pricing information
  - Multilingual support (English/German/French)
- **Application Menu**:
  - Quick launch Star Citizen from configured installation directory
  - GitHub repository access
  - About dialog with copyright information
- **Settings Management**:
  - Installation Directory configuration
  - Backup Directory configuration with browse dialog
  - Settings persistence across application restarts
- **Tools & Directory Management**:
  - **Backup Directory**: Delete backup contents
  - **User Directory**: Backup, restore, and delete user data
  - **Shader Directory**: Delete shader cache
  - **Log Directory**: Delete logs with automatic size calculation and display
- **HUD overlays** (Windows): transparent, click-through windows above the game that show live data from the game's local telemetry service: on foot, flight, mining and salvage (see [HUD overlays](#hud-overlays))
- **Cross-platform**: Built with Tauri 2 for Windows, macOS, and Linux
- **Multi-language Support**: Automatically detects OS language (English, German, and French supported)
- **Modern UI**:
  - Vue 3 with Composition API
  - Custom RSI-inspired theme with sharp corners and blue glowing accents
  - Responsive design with dynamic font sizing
  - Noise texture overlay and atmospheric gradients

## HUD overlays

Backers Little Helper can show HUDs above the game using the local telemetry service of Star Citizen (enable it in the Telemetry tab; the app only reads telemetry and never triggers game actions; nothing leaves your PC). The HUDs work in windowed and borderless mode, not in exclusive fullscreen. Windows only.

![On-foot HUD](docs/images/hud-onfoot.png)
*On foot: health, oxygen, heart rate, needs, temperatures, radiation, location and the tracked contract*

![Flight HUD](docs/images/hud-flight.png)
*Flight: speed, altitudes, shields, fuel, IFCS switches, quantum travel and warning lamps*

![Mining HUD](docs/images/hud-mining.png)
*Mining*

![Salvage HUD](docs/images/hud-salvage.png)
*Salvage*

- Each HUD can be moved, scaled and made more transparent; the frame and title and a dark background are optional. Edit mode: `Ctrl+Shift+H` (configurable).
- Automatic profiles open the fitting HUD (on foot, flight, mining, salvage) from the game state.
- **Limits of the data**: the telemetry has no rock, laser, cargo or tractor-beam data, so the mining and salvage HUDs show the ship state and the way home, not rock analysis. There is no damage per ship component, only the hull, the shield faces and the warning lamps.
- The ship drawing in the flight, mining and salvage HUDs is a generic silhouette per ship class, drawn by us (no game models or artwork).
- The screenshots show the HUDs with fake data (the interface language follows your system language).
- Details for developers: [docs/telemetry-backend.md](docs/telemetry-backend.md)

## Prerequisites

- [Node.js](https://nodejs.org/) (v20.19+ or v22.12+)
- [Rust](https://www.rust-lang.org/) (v1.90.0 or higher)
- npm or yarn package manager

## Installation

1. Clone the repository:
```bash
git clone git@github.com:pfitzer/BackersLittlleHelper.git
cd BackersLittleHelper
```

2. Install dependencies:
```bash
npm install
```

## Development

Run the application in development mode:

```bash
npm run tauri dev
```

To develop the HUDs without the game, start the fake telemetry service in a second terminal, then connect to the printed address with passphrase `mock` in the Telemetry tab (Windows only):

```bash
npm run mock:telemetry
```

## Code Quality

### Linting

Run ESLint to check code quality:

```bash
npm run lint
```

Auto-fix linting issues:

```bash
npm run lint:fix
```

### Testing

Run the test suite:

```bash
npm test
```

Run tests with UI:

```bash
npm run test:ui
```

Run tests in watch mode:

```bash
npm test -- --watch
```

## Building

Build the application for production:

```bash
npm run tauri build
```

The built application will be available in `src-tauri/target/release`.

### Running Unsigned Applications on Windows

If you're distributing unsigned builds, users will see Windows SmartScreen warnings. Here's how to bypass them:

**When downloading:**
1. Download the installer/executable
2. If browser warns about the file, click "Keep" or "Keep anyway"

**When running the installer/app:**
1. Double-click the executable
2. Windows SmartScreen will show "Windows protected your PC"
3. Click **"More info"** link
4. Click **"Run anyway"** button

**Alternative method (for .exe files):**
1. Right-click the executable
2. Select **Properties**
3. Check **"Unblock"** checkbox at the bottom
4. Click **Apply** → **OK**
5. Run the application normally

**Note:** These warnings appear because the application isn't code-signed.


## Project Structure

```
BackersLittleHelper/
├── src/                        # Vue.js frontend source
│   ├── components/             # Vue components
│   │   ├── __tests__/         # Component tests
│   │   │   ├── Home.test.js
│   │   │   ├── Settings.test.js
│   │   │   ├── Tools.test.js
│   │   │   └── Vehicles.test.js
│   │   ├── Home.vue           # Home dashboard with Comm-Links and server status
│   │   ├── Settings.vue       # Settings page component
│   │   ├── Tools.vue          # Tools & directory management component
│   │   └── Vehicles.vue       # Vehicle search and details component
│   ├── App.vue                # Main app component
│   ├── main.js                # Vue app entry point
│   ├── i18n.js                # Internationalization configuration
│   └── style.css              # Global styles with dynamic font sizing
├── src-tauri/                 # Tauri backend
│   ├── src/                   # Rust source code
│   │   └── main.rs            # Main Rust backend with menu system
│   ├── icons/                 # Application icons
│   ├── capabilities/          # Tauri security capabilities
│   ├── Cargo.toml             # Rust dependencies
│   └── tauri.conf.json        # Tauri configuration
├── index.html                 # HTML entry point
├── vite.config.js             # Vite configuration
├── vitest.config.js           # Vitest test configuration
└── package.json               # Node.js dependencies
```

## Technologies

- **Frontend**: Vue 3, Vite, vue-i18n
- **Backend**: Tauri 2, Rust
- **UI Framework**: Tailwind CSS with custom RSI-inspired theme
- **Code Quality**: ESLint, eslint-plugin-vue
- **Testing**: Vitest, Vue Test Utils (40 tests with 100% pass rate)
- **APIs**: Star Citizen Wiki API, RSI Status Feed (XML)
- **Tauri Plugins**:
  - FS (File System operations)
  - Dialog (File/folder selection)
  - HTTP (CORS-free API requests)
  - Opener (External links and URLs)
  - Shell (Process execution)

## Configuration

Settings are stored in the application data directory:
- **Windows**: `%APPDATA%\com.backers-little-helper\settings.json`
- **macOS**: `~/Library/Application Support/com.backers-little-helper/settings.json`
- **Linux**: `~/.config/com.backers-little-helper/settings.json`

## License

The code of this project is under the MIT License, see [LICENSE](LICENSE).

The telemetry features on Windows use the Star Citizen SDK crates from CIG, which are under the
separate *Star Citizen Developer Terms and Licence*. It permits free, non-commercial tools for Star
Citizen only. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and
[licenses/starcitizen-sdk](licenses/starcitizen-sdk). Copies are also shown in the app under
**Settings > About**.

## Unofficial

This project is unofficial and independent. It is neither endorsed nor supported by Roberts Space
Industries or Cloud Imperium Games. Star Citizen(R), Squadron 42(R), Roberts Space Industries(R)
and Cloud Imperium(R) are trademarks of Cloud Imperium Rights LLC. The app is and stays free: no
ads, sponsorship or paywalls.

## Privacy

The app reads the game's local telemetry service on your PC. The data stays on your PC and is
neither sent anywhere nor stored. Details are shown before the first connection. The telemetry
passphrase is read from your `USER.cfg` and not stored by the app. Support and privacy questions:
info@mp-development.de

## Author

Michael Pfister (info@mp-development.de)

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.