# PassVault

Passvault is a local-only password manager for Windows and Linux, built with Tauri 2, Rust, and Svelte. The vault is encrypted on this device; there is no account, server, telemetry, or sync in v1.

## Screenshots

<p align="center">
  <img src="img/passvault.png" alt="Passvault three-pane workspace showing navigation, a favorites list, and a login with a live TOTP code, email, and password" width="100%">
</p>

<p align="center"><sub>The workspace: navigation, searchable item list, and item details with live TOTP codes.</sub></p>

| New login | Item type picker |
|:---:|:---:|
| <img src="img/passvault_create.png" alt="New login composer with fields for title, email or username, password, TOTP secret, website, and note" width="100%"> | <img src="img/passvault_dropdown.png" alt="New item menu offering Login, Card, Note, and Other" width="100%"> |
| Compose logins with email, password, TOTP, website, and notes. | Pick Login, Card, Note, or Other when adding an item. |

## Features

- Create and unlock a vault protected by a master password.
- Store logins, secure notes, TOTP authenticator keys, and credit cards with dedicated number, expiration, cardholder, security code, and PIN fields.
- Use a Proton-inspired glass workspace in a native window (rounded corners on Windows 11), with optional SVG refraction accents and a CSS blur fallback.
- Follow the Windows or Linux appearance automatically, or choose from built-in light, dark, OLED, and color presets. Create, edit, duplicate, and delete custom themes in Settings; theme choices stay on this device. All themes share one token-driven style system.
- Show website logos next to items. Fetch them on demand in the editor, enable automatic fetching after saving an item, or fetch missing logos in Settings. Logo lookup is off by default and uses Icon Horse with a Google favicons fallback; only the website domain is sent. You can also upload a custom image. Logos are stored in the encrypted vault.
- Import Proton Pass CSV exports with a preview, unsupported-column warnings, and possible-duplicate detection. Login email, username, TOTP, notes, item type, source vault, and original timestamps are retained; card note payloads are mapped into card fields, while alias, identity, and custom-item note payloads are preserved.
- Generate passwords with guaranteed selected character classes and no adjacent repeated characters, search and favorite items, and copy secrets with a 30-second clipboard clear attempt.
- Review destructive actions and operational errors in centered, keyboard-accessible dialogs with a blurred backdrop instead of native browser prompts.
- Scan a TOTP setup QR code from the screen: the vault window hides, each monitor shows a frozen frame, and you draw a box around the code to fill the 2FA key field. This is available on Windows and X11 sessions; it is disabled on Wayland, where absolute overlay placement and screen capture are compositor-dependent. Default setups are stored as a bare Base32 secret; custom algorithm, digit, or period settings are stored as an `otpauth://` URI.
- Automatically lock after 15 minutes of inactivity.
- Export and restore an encrypted `.passvault` backup.

## Windows Development Setup

Install:

- Rust stable with the MSVC target (`rustup default stable-x86_64-pc-windows-msvc`).
- Visual Studio 2022 Build Tools with the Desktop development with C++ workload and Windows SDK.
- Node.js LTS and npm.
- Microsoft Edge WebView2 Runtime.

Then run from this folder:

```powershell
npm install
npm run tauri dev
```

Build Windows installers with:

```powershell
npm run tauri build
```

The NSIS and MSI installers are written under `src-tauri/target/release/bundle/`.

## Linux Installation

### From a package (recommended)

Download the bundle for your distribution from the release page, or build one as described below.

Debian/Ubuntu:

```bash
sudo apt install ./Passvault_0.2.4_amd64.deb
```

Fedora/RHEL:

```bash
sudo dnf install ./Passvault-0.2.4-1.x86_64.rpm
```

AppImage (any distribution):

```bash
chmod +x Passvault_0.2.4_amd64.AppImage
./Passvault_0.2.4_amd64.AppImage
```

The `.deb` and `.rpm` packages install a `passvault` binary to `/usr/bin` and add an application-menu entry. The AppImage is self-contained apart from the system libraries listed in the next section.

### From source

Install the build dependencies from [Linux Development Setup](#linux-development-setup), then package or install a release build:

```bash
npm install
npm run tauri build
```

Bundles are written under `src-tauri/target/release/bundle/`. To install just the binary without packaging:

```bash
sudo install -Dm755 src-tauri/target/release/passvault /usr/local/bin/passvault
```

### Runtime notes

- WebKitGTK 4.1 must be installed at runtime (`libwebkit2gtk-4.1-0` on Debian/Ubuntu, `webkit2gtk-4.1` on Arch).
- "Keep unlocked between launches" requires a Secret Service provider: KWallet on Plasma, GNOME Keyring elsewhere.
- TOTP screen scanning requires an X11 session; it is disabled on Wayland.

## Linux Development Setup

On Arch Linux, install the toolchain and Tauri/WebKitGTK build dependencies:

```bash
sudo pacman -S --needed base-devel rust nodejs npm webkit2gtk-4.1 \
  clang libxcb libxrandr dbus libpipewire
```

Debian/Ubuntu equivalents: `build-essential`, `libwebkit2gtk-4.1-dev`, `libxcb1-dev`, `libxrandr-dev`, `libdbus-1-dev`, `libpipewire-0.3-dev`, `libwayland-dev`, `libegl-dev`, `clang`, `pkg-config`, plus Rust and Node.js.

Then run and build with the same npm commands:

```bash
npm install
npm run tauri dev
npm run tauri build
```

Linux bundles (`.deb`, `.rpm`, AppImage) are written under `src-tauri/target/release/bundle/`; use `npm run tauri build -- --bundles deb` to build only one format. File dialogs use the XDG desktop portal, and persistent unlock uses the Secret Service (KWallet on Plasma, GNOME Keyring elsewhere).

## Storage and Security Notes

- Vault data is kept in the per-user application data directory (Windows: **Local** AppData; Linux: `~/.local/share/app.passvault.desktop`) and encrypted with Argon2id-derived keys and XChaCha20-Poly1305 authenticated encryption.
- Losing the master password means losing access to the vault. Keep encrypted backups somewhere safe and separate from this device.
- Restoring a backup replaces the current vault and requires the backup's master password.
- TOTP codes are generated locally with SHA-1/6-digit/30-second defaults, while explicit `otpauth://` parameters are honored. Secret normalization accepts Base32 formatting and raw-secret fallback. Treat imported CSV files, screenshots, clipboard contents, and exported backups as sensitive.
- Screen scanning reads monitor pixels into memory only: no screenshot is written to disk and nothing is sent over the network. The overlay shows the full frozen frame (dimmed outside your selection) until it closes, so scan only a region showing the QR code. Windows protected by DRM or hardware composition can capture as black, which prevents a QR code in them from being read. Screen scanning is disabled on Wayland and requires an X11 session on Linux.
- Persistent unlock stores the derived vault key with Windows DPAPI on Windows and in the user's Secret Service (KWallet/GNOME Keyring) on Linux. It is protected by the login session, not by a separate passphrase.
- This is an early v1 and has not received an independent security audit. Do not make it the only copy of important credentials until you have verified import, restore, and recovery behavior yourself.
