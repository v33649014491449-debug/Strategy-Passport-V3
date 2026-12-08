import original from './v2-recording.json' with {type:'json'};
import bundle from './small-recordings.json' with {type:'json'};
export const archives=[original,...bundle.tapes].map(t=>({...t,frames:t.frames.map(f=>({...f,bars:bundle.bars}))}));
