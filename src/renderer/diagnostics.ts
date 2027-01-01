// Session-only numeric measurements. No transcript, credential, URL or audio fields.
export const audioStats={
  connectionMs:0, submissions:0, firstAudioMs:0, maxPacketGapMs:0,
  bufferMs:0, underruns:0, completed:0, interruptions:0, reconnects:0,
  lastCloseCode:0, failures:0
};
export function resetStats(){
  for(const key of Object.keys(audioStats) as (keyof typeof audioStats)[])audioStats[key]=0;
}
