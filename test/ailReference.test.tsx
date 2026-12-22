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
