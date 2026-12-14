// Server-only parts of agent sign-up: the key in George's emailed Approve link. The rest is in signupClient.ts.
import { createHmac } from 'node:crypto';
export * from './signupClient';

const secret = () => process.env.SUPABASE_SECRET_KEY ?? '';
/** The key in George's emailed Approve link (good for 14 days). */
export const approveKey = (uid: string, exp: number) => createHmac('sha256', secret()).update(`signup:${uid}:${exp}`).digest('hex').slice(0, 32);
export const approveOk = (uid: string, exp: number, k: string, now = Date.now()) => !!secret() && exp * 1000 > now && k === approveKey(uid, exp);
