// A stand-in for the one uuid call @profullstack/auth-system makes. Written for Tavi.
import {randomUUID} from 'node:crypto'
export const v4=()=>randomUUID()
export default {v4}
