import {archives as previous} from './small-archives.mjs';
import featured from './combo-featured.json' with {type:'json'};
import bars from './combo-archive-bars.json' with {type:'json'};
import {cut5,WINDOW} from './combo-strategies.mjs';
const older=previous.map(tape=>({...tape,frames:tape.frames.map(f=>({...f,bars:bars.filter(row=>row[0]<cut5(f.at)).slice(-WINDOW)}))}));
export const archives=[...older,featured];
