// Spotter "Add from links": parsing helpers. Made-up content.
import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { htmlText, linkId, officeText, zoomClipId, zoomText } from '../src/arc/links';

describe('links', () => {
  it('finds Zoom clip ids and lays out their transcripts', () => {
    expect(zoomClipId('https://us06web.zoom.us/clips/share/abcDEF123456xyz')).toBe('abcDEF123456xyz');
    expect(zoomClipId('https://example.com/x.pdf')).toBeNull();
    expect(zoomText([{ startTime: '00:00:01.0', text: 'Hi.' }, { startTime: '00:01:05.2', text: 'Next.' }])).toBe('[0:01] Hi.\n\n[1:05] Next.');
  });
  it('reads PowerPoint slides with notes and Word paragraphs', () => {
    const pptx = zipSync({ 'ppt/slides/slide2.xml': strToU8('<p:sld><a:p><a:r><a:t>Second</a:t></a:r></a:p></p:sld>'),
      'ppt/slides/slide1.xml': strToU8('<p:sld><a:p><a:r><a:t>Ask for </a:t></a:r><a:r><a:t>referrals &amp; more</a:t></a:r></a:p></p:sld>'),
      'ppt/notesSlides/notesSlide1.xml': strToU8('<a:p><a:r><a:t>Say it slowly</a:t></a:r></a:p><a:p><a:r><a:t>1</a:t></a:r></a:p>') });
    expect(officeText(pptx)).toBe('Slide 1:\nAsk for referrals & more\nNotes: Say it slowly\n\nSlide 2:\nSecond');
    const docx = zipSync({ 'word/document.xml': strToU8('<w:body><w:p><w:r><w:t>One</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Two</w:t></w:r></w:p></w:body>') });
    expect(officeText(docx)).toBe('One\nTwo');
  });
  it('strips web pages to text and gives stable ids', () => {
    expect(htmlText('<html><script>x()</script><p>Hello</p><p>World &amp; more</p></html>')).toBe('Hello\n World & more');
    expect(linkId('https://a.example/x')).toBe(linkId('https://a.example/x'));
    expect(linkId('https://a.example/x')).not.toBe(linkId('https://a.example/y'));
  });
});
