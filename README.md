# Keyloom

A small, fast keymap editor for keyboards running ZMK firmware with Studio support. Preact, no UI library, its own protobuf codec.

![A split keyboard in Keyloom with the D key selected and its hold and tap actions below](docs/editor-light.png)

- Every key shows both what it does when tapped and when held.
- Find a key by searching, or just press it.
- Edits take effect right away, with undo and redo. They stay on the keyboard once you save.
- Add, rename, reorder and remove layers.
- Try it without a keyboard, using the built-in demo.

| Dark theme | Searching for a key |
| --- | --- |
| ![The System layer in the dark theme, editing a Bluetooth profile key](docs/editor-dark.png) | ![Search results for "vol" listing the volume keys](docs/search.png) |

![The start screen, with buttons to connect or try the demo](docs/start.png)

Used so far on a real Swept. Reports from other keyboards are welcome.

## Download

Installer and portable builds for Windows, and a portable build for Linux, are on the [releases page](../../releases/latest).

## Build

```
npm install --ignore-scripts   # a dev dependency's install script fails on Windows without this
npm run dev                    # develop
npm test                       # codec checked against the official client, store checked against a pretend keyboard
npm run build                  # static site in dist/
npm run app                    # Windows app in release/Keyloom.exe (needs the .NET 9 SDK)
```

The Windows app reaches keyboards over Bluetooth as well as USB. Pair the keyboard in Windows settings first.

Serve `dist/` over HTTPS (or localhost); browsers block Web Serial otherwise. In Chrome or Edge it can be installed as an app and works offline.

| File | Holds |
| --- | --- |
| `src/proto.ts` | message schema and codec |
| `src/rpc.ts` | framing, one-at-a-time requests, timeouts |
| `src/transports.ts` | USB serial, Bluetooth |
| `src/native.ts` | bridge to the Windows app |
| `windows/` | the Windows app: window, Bluetooth and USB access |
| `linux/` | the Linux launcher |
| `src/store.ts` | all state, edits, undo and redo |
| `src/demo.ts` | pretend keyboard for the demo and tests |
| `src/ui/` | components |

To release, set the version in `package.json`, then push a matching tag such as `v0.1.0`. GitHub Actions builds and publishes the files.

Made by [tocky](https://tocky.io.vn). Independent project, not made or endorsed by the ZMK project. Apache License 2.0; see `NOTICE`.
