# Data and controls

MAYA runs on your PC and connects to external services when you use online features.

| Feature | Data involved | What you can do |
| --- | --- | --- |
| Talk and typed AI requests | Voice frames, text, session instructions and selected context can reach Google | End Talk, mute input, choose offline setup or remove the profile |
| Local wake detection | Locally trained voice templates | Disable wake listening or reset the app |
| Memory | Saved facts on disk, relevant facts can enter online conversations | Review, edit, delete or change memory mode |
| Screen and camera | Frames from a chosen source can enter the online session | Pick a single window, mask regions, pause or stop |
| Planner | Tasks, reminders, notes, meeting and study material | Delete records or clear planner data |
| Research | Search terms go to Wikipedia and Crossref | Use public queries only |
| WhatsApp | Session data, selected chat content and optional suggestions | Review drafts, disconnect linked sessions and leave Business mode off unless configured |
| Desktop tools | Window names, application state and file operations | Inspect results, stop tasks and disable automation |

Sensitive records such as API profiles, memories, wake templates and planner data use Electron safeStorage on Windows. Ordinary preferences and interface layout also use local files or browser storage. Do not assume every file is encrypted.

Uninstalling keeps local profiles. Review Settings → System before removing the app. A local reset does not undo sent messages, change online accounts or delete provider records. Review provider terms and data policies separately before using personal information.
