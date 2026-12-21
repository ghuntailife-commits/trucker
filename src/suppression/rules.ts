export const RESTRICTED='Contact restricted — Do Not Call. Calls and texts are blocked.';
export const UNAVAILABLE='Could not verify contact restrictions. Try again before continuing.';
export function phoneKey(raw:unknown) {
 if(typeof raw!=='string') return '';
 const digits=raw.replace(/\D/g,'');
 return /^1?\d{10}$/.test(digits)?digits.slice(-10):'';
}
export function stopRequest(body:unknown, carrierOptOut:unknown=false){
 return carrierOptOut === true || carrierOptOut === 'STOP' ||
   (typeof body === 'string' && /^(stop|stopall|unsubscribe)$/i.test(body.trim()));
}
export type PhoneRow={phone?:string;backup?:string;spouse?:{phone?:string}|null};
export const numbersOf=(c:PhoneRow)=>[c.phone,c.backup,c.spouse?.phone].map(phoneKey).filter(Boolean);
export type RegistryEntry={id:number;phone:string;agent:string;reason:string;source:string;recorded_at:string;contact_name:string};

