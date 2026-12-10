// Edited email bodies (made-up content only).
import { describe, expect, it } from 'vitest';
import { editedForSend, cleanEdited } from '../src/email/edited';

describe('edited emails', () => {
  it('maps the preview pictures back to the inline attachments', () => {
    const h = '<p>Hi Sam, thanks!</p><img src="/email/logo.png"><img src="data:image/png;base64,AAAA">';
    expect(editedForSend(h, 'data:image/png;base64,AAAA')).toBe('<p>Hi Sam, thanks!</p><img src="cid:siglogo"><img src="cid:sigphoto">');
    expect(editedForSend('<img src="https://www.dispatchdialer.com/email/logo.png">', undefined)).toBe('<img src="cid:siglogo">');
  });
  it('takes out anything that runs code', () => {
    expect(cleanEdited('<p onclick="x()">Hi</p><script>alert(1)</script><a href="javascript:x()">a</a><iframe src="x"></iframe>'))
      .toBe('<p>Hi</p><a href="#">a</a>');
  });
});
