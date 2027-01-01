# Validation guide

On Windows run `npm.cmd run verify:phase8` to check dependencies, compile, run the Node suite, audit dist and run the native encryption and window tests. Close MAYA before native testing. Use a disposable account for installation checks.

## Renderer fixtures

Install Google Chrome. After npm ci, install the optional driver locally.

```bat
npm.cmd install --no-save --package-lock=false playwright-core@1.56.1
npm.cmd run build
npm.cmd run test:renderer
node tests/planner-fixture.cjs --screenshots
```

These fixtures run the built renderer with simulated IPC, synthetic media, dummy profiles and sample requests. They cover avatar changes, Talk controls, screen sharing, captions, the tour and planner. The screenshot command replaces the three sample JPEGs. Browser runs passed during preparation. Native Electron tests returned 2147483651 and must be checked on a compatible Windows machine.

## Manual acceptance

- Start offline, finish setup and replay the tour. Restart and verify layout and avatar selection.
- Use a dedicated key for English, Telugu and mixed-language replies. Interrupt, mute, resume and end. Check that capture stops.
- Test a timer, dismissal, custom snooze and a new timer. Verify notes after restart.
- Share a harmless window. Check changed numbers, masking, pause and stop. Verify the camera is off after restart.
- Exercise desktop actions with Calculator and disposable files. Test Gmail drafts without sending. Test emergency stop before any multi-step workflow.
- With a fresh Windows user, build using npm.cmd run package:beta only after native checks pass. Verify installation, shortcuts, second launch, uninstall and retained data. The packaging script uses the Windows .NET Framework compiler. Local builds are unsigned.
