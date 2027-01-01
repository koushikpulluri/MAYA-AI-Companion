const paths = {
  send:'M3 11 21 3l-7 18-3-7-8-3zM11 14 21 3',
  settings:'M10 2h4l.7 2.5 2 .9 2.4-1.1 2.1 3.5-2 2 .2 2.2 2 1.9-2 3.6-2.7-.5-2 1.2L14 22h-4l-.8-3.1-2-1.2-2.5.6-2.1-3.6 2-2v-2.4l-2-2L4.7 5l2.7.7 2-1.2z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  whatsapp:'M4 17a9 9 0 1 1 3 3l-5 2 2-5z M8 8c0 4 4 8 8 8l1-2-3-1-1 1-3-3 1-1-1-3-2 1z',
  planner:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 3v4m10-4v4M3 10h18M8 15l3 3 5-5',
  memories:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14',
  screen:'M2 4h20v13H2z M12 17v4m-4 0h8',
  voice:'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
  mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1M12 19v3',
  mute:'M3 3l18 18M9 5a3 3 0 0 1 6 0v6M5 11v1a7 7 0 0 0 11 6M19 11v1l-.3 2M12 19v3',
  type:'M1 5h22v14H1zM5 9h.2M9 9h.2M13 9h.2M17 9h.2M5 12h.2M9 12h.2M13 12h.2M17 12h.2M8 15h8',
  stop:'M5 5h14v14H5z',close:'M6 6l12 12M18 6 6 18',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',reset:'M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7',
  float:'M3 8V3h5M3 3l7 7M21 16v5h-5M21 21l-7-7',sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  moon:'M20 15A9 9 0 0 1 9 3a9.5 9.5 0 1 0 11 12Z'
};
export function Icon({name}:{name:keyof typeof paths}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill={name==='stop'?'currentColor':'none'}
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}
