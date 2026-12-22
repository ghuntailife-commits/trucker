import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { listing, probe } from '../src/pos/impactInstall';
import { ImpactInstall } from '../app/ui/impactInstall';
const id = 'abcdefghijklmnop'.repeat(2);
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
it('hides the entry until configured with a store ID', () => {
  for (const value of ['', 'https://example.com', 'z'.repeat(32), id + '/']) {
    vi.stubEnv('NEXT_PUBLIC_IMPACT_EXTENSION_ID', value);
    expect(renderToStaticMarkup(<ImpactInstall />)).toBe('');
  }
  vi.stubEnv('NEXT_PUBLIC_IMPACT_EXTENSION_ID', id);
  expect(renderToStaticMarkup(<ImpactInstall />)).toContain('https://chromewebstore.google.com/detail/' + id);
  expect(listing(undefined)).toBeNull();
});
it('sends just a version request to the configured extension', async () => {
  const sendMessage = vi.fn((_id, _msg, cb) => cb({version:'1.2.3'}));
  expect(await probe(id, {sendMessage})).toBe('1.2.3');
  expect(sendMessage).toHaveBeenCalledWith(id,{type:'dispatch.impact.version'},expect.any(Function));
  expect(await probe(id, {sendMessage, lastError:{}})).toBeNull();
  expect(await probe(id, {sendMessage:(_,__,cb) => cb({version:'bad'})})).toBeNull();
  expect(await probe(id)).toBeNull();
});
it('recovers from an unavailable or unresponsive extension', async () => {
  vi.useFakeTimers();
  const response = probe(id, {sendMessage:()=>{}});
  await vi.advanceTimersByTimeAsync(1900);
  expect(await response).toBeNull();
  expect(await probe(id, {sendMessage:()=>{throw Error()}})).toBeNull();
});
it('responds only to a version check in a Dispatch top frame', () => {
  const receive=vi.fn(), reply=vi.fn();
  runInNewContext(readFileSync('tools/impact-import/launch.js','utf8'), {chrome:{
    action:{onClicked:{addListener:vi.fn()}},runtime:{onMessageExternal:{addListener:receive},getManifest:()=>({version:'1.2'})}
  }});
  const handler=receive.mock.calls[0][0], msg={type:'dispatch.impact.version'};
  const sender={origin:'https://www.dispatchdialer.com',frameId:0};
  handler(msg,{...sender,origin:sender.origin+'.invalid'},reply);
  handler(msg,{...sender,frameId:2},reply);
  handler({type:'transfer'},sender,reply);
  handler({...msg,text:'example'},sender,reply);
  expect(reply).not.toHaveBeenCalled();
  handler(msg,sender,reply);
  expect(reply).toHaveBeenCalledWith({version:'1.2'});
});
