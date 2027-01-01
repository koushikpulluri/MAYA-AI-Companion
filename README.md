![MAYA — A voice companion for your desktop](docs/images/maya.svg)

<div align="center">

![Windows x64](https://img.shields.io/badge/Windows-x64-6841bb?style=flat-square)
![Beta](https://img.shields.io/badge/Beta-8.7.1-8957dd?style=flat-square)
![Electron](https://img.shields.io/badge/Electron-41-31264d?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-463779?style=flat-square)
[![MIT](https://img.shields.io/badge/License-MIT-35645f?style=flat-square)](LICENSE)

[Get started](#get-started) · [Features](#features) · [Architecture](#architecture) · [Project history](#project-history) · [Contribute](CONTRIBUTING.md)

</div>

# MAYA AI Companion

**Designed and developed by Koushik Pulluri, with AI-assisted development.**

MAYA is a Windows desktop companion for people who want to keep working while they talk. Ask a question in English, Telugu or Tenglish, switch to a floating companion, and share a window when pointing at the problem is easier than describing it.

The project began with a practical question. Could a voice assistant remember a preference between sessions, help explain an error on screen and keep a timer running while its main window is minimized? MAYA brings those workflows together in an Electron app.

![MAYA in dark mode with its animated companion, Talk button and movable message bar](docs/images/companion.jpg)

> **Windows beta** · This repository contains the application source and two original robot mascots. Earlier personal avatar videos and private profiles are excluded. The screenshots use the real renderer with simulated desktop services and sample data. Native Windows verification is still open.

## Get started

Use a Windows x64 PC with Git, Node.js 22.12 or newer in the 22.x series, and npm 10 or newer. Open Command Prompt in a development directory.

```bat
git clone https://github.com/koushikpulluri/MAYA-AI-Companion.git
cd MAYA-AI-Companion
npm.cmd ci
npm.cmd run build
npm.cmd start
```

1. Choose an optional name, a character and a voice. Decide if MAYA should automatically remember useful details.
2. Choose **Continue offline** to explore the interface and local planner. Online conversation needs your own [Gemini API key](https://aistudio.google.com/apikey). Enter it in setup or **Settings → Voice**. Never put the key in source files.
3. Choose **Talk**. Use **Mute mic** to pause your input and **End** to disconnect. Try typing a second question without closing the conversation.
4. Drag the dots on the message bar to move it, or drag its right edge to change its width. **Settings → General** lets you reset the layout and replay the tour.
5. For a first visual test, share a blank editor window with a number in it. Ask MAYA to read the number, change it and ask again. Stop sharing when finished.

The source is free to use under the MIT license. The hosted model requires internet access and available quota. Provider availability and costs can vary. Offline mode does not supply a local language model.

## Features

| Area | What to try | Boundaries |
| --- | --- | --- |
| Voice | Natural turns, interruptions, local wake phrase training, voice previews and captions | Audio hardware, background settings and model access affect results |
| Companion | Two video avatars, listening and speaking states, resizable Float, light and dark themes | The public edition includes silent WebM clips |
| Memory | Review, search, edit and remove saved facts or opt into automatic capture | Check extracted facts before relying on them |
| Vision | Share a display, window or camera, mask regions, pause and stop | Shared images may be processed online |
| Planner | Tasks, notes, timers, recurring reminders, snooze and a daily overview | Keep MAYA running for alerts |
| Study | Search Wikipedia and Crossref, organize sources, create study cards and meeting notes | Public searches leave the device |
| Desktop automation | Open Calculator, highlight a control or draft an email | Experimental. App versions, focus and permissions affect reliability |
| WhatsApp | Link by QR, review a conversation and prepare a signed draft | Personal login does not enable unattended inbox replies. The Business integration is separate |

<table>
<tr><td width="50%"><img src="docs/images/tour.jpg" alt="MAYA first-run tour highlighting the message bar"/></td><td width="50%"><img src="docs/images/planner.jpg" alt="Planner with a sample sensor testing task"/></td></tr>
<tr><td>First-run guidance</td><td>Task planning</td></tr>
</table>

### A few things to say

- “Remind me to drink water in ten minutes.”
- “Explain pulse width modulation in simple terms.”
- “ఈ కోడ్‌లో తప్పు ఎక్కడ ఉంది?” — Where is the error in this code? Share the editor first.
- “Repu meeting kosam oka checklist prepare cheyyi.” — Prepare a checklist for tomorrow’s meeting.

## Architecture

```mermaid
flowchart TD
  UI[React desktop and Float] <--> IPC[Isolated preload bridge]
  IPC <--> Main[Electron main process]
  Main <--> Store[Local profiles, memory and planner]
  Main <--> Live[Voice and vision session]
  Live <--> Cloud[Gemini API]
  Main --> Policy[Action checks and cancellation]
  Policy --> Windows[Windows desktop helpers]
  Main --> Search[Wikipedia and Crossref]
  classDef violet fill:#332051,stroke:#b59aff,color:#fff
  class UI,Main,Live,Policy violet
```

The renderer owns the conversation controls, animation and media pipeline. The preload bridge exposes specific operations. The main process manages windows, stored data, network sessions and desktop actions. See [architecture and source map](docs/ARCHITECTURE.md) for module boundaries.

## Privacy and controls

- Start with a test account and harmless sample data. Review the [data flow](PRIVACY.md) before connecting services.
- Keep login screens, passwords and private messages out of shared windows. Masks cover only the regions you select.
- To interrupt automation, use the emergency shortcut **Ctrl + Alt + Shift + X** when registered. Verify the outcome before retrying a task.
- Report security problems privately using [SECURITY.md](SECURITY.md). Do not attach real conversations, API keys or profile folders.

## Testing and release status

| Check | Latest local evidence |
| --- | --- |
| Build and core suite | 213 of 213 tests passed |
| App output | File allowlist and text privacy checks passed |
| Native encryption and window suites | Both exited with code 2147483651 in the build environment |
| Live accounts, installation and upgrades | Require Windows acceptance testing |

```bat
npm.cmd run verify:core
npm.cmd run audit:privacy
npm.cmd run test:encryption
npm.cmd run test:window
```

See [the test guide](docs/TESTING.md) for browser simulations and manual checks. Treat this as a source beta. No production installer is endorsed here.

## Project history

| Phase | What changed |
| --- | --- |
| 0 · Planning | Defined a Windows-first companion with permission-based tools and local storage |
| 1 · Desktop | Added a single application window, navigation, settings and persistent themes |
| 2 · Voice | Integrated microphone input, audio playback, live conversation and interruption handling |
| 3 · Character | Moved from a 3D prototype to video loops with green removal and transitions |
| 4 · Memory | Added persistent personal facts, recall and user-controlled editing |
| 5 · Vision | Introduced screen selection, camera input, masks and background controls |
| 6 · Actions | Built desktop helpers, task cancellation and the floating companion |
| 7 · Productivity | Added reminders, study tools, research, meeting notes and messaging assistance |
| 8 · Beta | Added privacy reset, onboarding, movable controls, regression checks and Windows packaging |

## What comes next

Priorities include reliable task interruption, native Windows validation, Gmail and YouTube workflows, and safer contact matching. See the [roadmap](docs/ROADMAP.md) and [changelog](CHANGELOG.md).

## Contributing

Pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md). Reproducible bug reports and language corrections are especially useful.

## License

[MAYA source and original demo assets](LICENSE) are available under the MIT license. Dependencies retain their own licenses. See [third-party notes](docs/NOTICES.md).
