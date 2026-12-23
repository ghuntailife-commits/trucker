import {describe as describeCode,findEntries} from '../app/ui/ailLookup';
import {AilReference} from '../app/ui/ailReference';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {it,expect} from 'vitest';
it('keeps the exact printed code visible before loading',()=>{
  const markup=renderToStaticMarkup(createElement(AilReference,{code:'STRC1OFN'}));
  expect(markup).toContain('STRC1OFN');
  expect(markup).not.toContain('STRC10FN');
});
it('separates normalized spelling, family, conflicts and unknown',()=>{
  expect(describeCode('STRC10FN')).toMatchObject({trusted:true,status:'Verified'});
  expect(describeCode('STRC1OFN')).toMatchObject({trusted:false,normalized:true});
  expect(describeCode('WLEX4FN').status).toBe('Related codes only');
  expect(describeCode('TL10').trusted).toBe(false);
  expect(describeCode('QQZZ9').status).toBe('Unknown code');
  expect(describeCode('WLSMS')).toMatchObject({trusted:false,select:true});
});
it('finds codes, natural wording, forms and printed plan numbers',()=>{
  expect(findEntries('strc10fn')[0]?.code).toBe('STRC10FN');
  expect(findEntries('10 yr ren conv').length).toBeGreaterThan(0);
  expect(findEntries('21000').some(e=>e.code==='SRWLMS')).toBe(true);
  expect(findEntries('5 230 45').some(e=>e.code==='TRC10FN')).toBe(true);
  expect(findEntries('  ')).toEqual([]);
});
it('uses dictionary match kinds and classification holds',()=>{
  for(const code of ['WOP','LTLR-MN'])expect(describeCode(code).normalized).toBe(false);
  for(const code of ['WLSMS','RWLSMS','WLSLMS'])expect(describeCode(code)).toMatchObject({select:true,trusted:false});
  for(const code of ['WLS18M','WLSPL'])expect(describeCode(code).select).toBe(false);
});

it('distinguishes paid-up schedule, uncertain variants and unresolved codes',()=>{
 expect(describeCode('LLPU65MS').meaning).toMatch(/65 · male smoker/);
 expect(describeCode('LLPU65MS').cite).toContain('1 223 30');
 expect(describeCode('SRWL3MN').status).toMatch(/Family only/);
 expect(describeCode('RECOUP').status).toBe('Unconfirmed');
 expect(describeCode('WA70M').meaning).toContain('AD&D');
});

it('preserves dictionary fields alongside the ARC note and keeps Select Life pending',()=>{
 const ref=describeCode('LLPU65MS');
 expect(ref.entry?.forms).toContain('22000');
 expect(ref.details).toContain('Form 22000');
 expect(ref.details).toContain('L6 Effective 1/1/2016');
 expect(ref.status).not.toBe('ARC reference');
 const held=describeCode('WLSMS');
 expect(held.details).toContain('Select Life series');
 expect(held.status).toContain('pending review');
});
it('keeps weak matches and agency guidance out of exact source rows',()=>{
 for(const code of ['MLPU65M','LPU80','WA70M','B2000']){
   expect(describeCode(code).status).toContain('check form');
   expect(describeCode(code).trusted).toBe(false);
 }
 expect(describeCode('B2000').cite).toContain('no AIL list row');
});
