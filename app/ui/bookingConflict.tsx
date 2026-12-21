import type { Check } from '../../src/calendar/bookingCheck';
import { TZ, TZ_ABBR } from './shared';
const format = new Intl.DateTimeFormat('en-US',{timeZone:TZ, weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
export function BookingConflict({hit, pick}: {hit: ReturnType<Check>; pick:(at:number)=>void}) {
  if (!hit) return null;
  return <div className="booking-conflict">
    <strong role="status">Time overlaps an existing {hit.reason}.</strong>
    {hit.alternatives.length ? <><small>Other openings · {TZ_ABBR}</small>
      <div>{hit.alternatives.map(at => <button type="button" className="btn sm" key={at} onClick={()=>pick(at)}>{format.format(at)}</button>)}</div></>
      : <small>No openings found in the next two weeks. Choose another time or keep the overlap.</small>}
  </div>;
}
