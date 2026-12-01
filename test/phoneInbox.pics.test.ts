// Pictures in text threads (George, 2026-12-01). Made-up numbers only.
import { describe, expect, it } from 'vitest';
import { conversations } from '../src/phone/inbox';

describe('pictures in texts', () => {
  it('shows a sent picture and a received one', () => {
    const ev = [
      { id: 's1', type: 'message.sent', phone: '+13865550172', at: 1, payload: { source: 'twilio', pic: 'https://x.test/api/twilio/media/a?k=1', text: '[a picture] Here you go' } },
      { id: 'r1', type: 'message.received', phone: '+13865550172', at: 2, payload: { source: 'twilio', data: { object: { text: '[a picture]', media: ['https://media.example.test/1.jpg'] } } } },
      { id: 's2', type: 'message.sent', phone: '+13865550172', at: 3, payload: { source: 'twilio', text: 'thanks' } },
    ];
    const [c] = conversations(ev as never, () => null);
    expect(c.msgs[0].pics).toEqual(['https://x.test/api/twilio/media/a?k=1']);
    expect(c.msgs[0].text).toBe('Here you go');
    expect(c.msgs[1].pics).toHaveLength(1);
    expect(c.msgs[1].text).toBe('');
    expect(c.msgs[2].pics).toBeUndefined();
  });
});
