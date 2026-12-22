import { expect, it } from 'vitest';
import { matchingContacts, paceSeries } from '../app/ui/experienceMetrics';
import { productionWindow } from '../src/rules/prodMonth';
const tz='America/New_York';
const at=Date.parse('2026-12-21T05:00:00Z');

it('starts January after a short December and credits assigned ALP once',()=>{
  const jan=productionWindow(at,null,tz);
  expect(jan.label).toBe('January');
  expect(productionWindow(at,jan.prevStart,tz).days).toBe(21);
  const sales=[
    {at:at-1,prodAt:at,alp:50,alpType:'Standard' as const},
    {at:at-1,alp:12,alpType:'Trial' as const},
    {at:at+86400000,alp:40,alpType:'Trial' as const}
  ];
  expect(paceSeries(sales,at,1,tz,'Total')).toEqual([50]);
  expect(paceSeries(sales,at,2,tz,'Standard')).toEqual([50,50]);
  expect(paceSeries(sales,at,2,tz,'Trial')).toEqual([0,40]);
});
it('indexes by local calendar day through spring DST',()=>{
  const sale={at:Date.parse('2026-03-09T04:00Z'),alp:21,alpType:'Trial' as const};
  expect(paceSeries([sale],Date.parse('2026-03-08T05:00Z'),2,tz,'Total')).toEqual([0,21]);
});
it('matches list and local-hour totals, with exclusive upper bounds and distinct agent IDs',()=>{
  const event={at:at+9*3600000,kind:'Dial' as const,count:2,list:'A',first:'Test',last:'Account',contactId:'a:1'};
  const range={from:at,to:at+86400000};
  const log=[event,{...event,kind:'Tag' as const,reach:true},{...event,contactId:'b:1',list:'B'},{...event,at:range.to}];
  expect(matchingContacts(log,range,{slot:'Mon|9'},tz)).toHaveLength(2);
  expect(matchingContacts(log,range,{list:'A'},tz)).toMatchObject([{dials:2,reached:1}]);
  expect(matchingContacts(log,range,{slot:'Mon|8'},tz)).toEqual([]);
});

it('separates local weekdays, midnight, retries and the two dial caps',()=>{
  const event={at,kind:'Dial' as const,count:1,list:'A',first:'Test',last:'Account',contactId:'a:1'};
  const range={from:at,to:at+86400000};
  const log=[1,2,5,10,11,15].map(dials=>({...event,dials}));
  for(const [cap,expected] of [[2,5],[5,4],[11,2]]){
    expect(matchingContacts(log,range,{attempt:cap,cap},tz)[0].dials).toBe(expected);
  }
  expect(matchingContacts(log,range,{weekday:'Mon',hour:'0'},tz)[0].dials).toBe(6);
  expect(matchingContacts(log,range,{weekday:'Sun'},tz)).toHaveLength(0);
  expect(matchingContacts(log,range,{hour:'1'},tz)).toHaveLength(0);
});
