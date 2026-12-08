import {createPass} from './v2-pass.mjs';
import {comboRule} from './combo-engine.mjs';
export {ACCOUNTS} from './v2-pass.mjs';
export const createComboPass=(wave,start,capital)=>createPass(wave,start,capital,comboRule(capital));
