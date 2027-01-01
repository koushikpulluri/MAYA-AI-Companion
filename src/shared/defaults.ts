export type Theme = 'light' | 'dark' | 'system';

export const defaults = Object.freeze({
  theme: 'system' as Theme,
  microphone: false,
  camera: false,
  screenSharing: false,
  automation: false,
  cloudSession: false,
  memoryRequiresApproval: true
});
