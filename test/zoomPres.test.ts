// Zoom presentations and uploaded transcripts (George, 2026-12-07). Made-up names only.
import { describe, expect, it } from 'vitest';
import { transcriptText } from '../src/meet/transcriptFile';
import { apptNear, makeState, readState, transcriptFile, zoomEventId } from '../src/zoom/zoom';

const VTT = `WEBVTT

1
00:00:01.000 --> 00:00:04.000
Pat Agent: Hi Sam, thanks for hopping on.

2
00:00:04.500 --> 00:00:06.000
Pat Agent: Do you have your letter handy?

3
00:00:06.500 --> 00:00:08.000
Sam Member: Yes I do.
`;

describe('transcript files', () => {
  it('turns a Zoom .vtt into speaker lines, joining one speaker\'s cues', () => {
    expect(transcriptText('GMT20261207.transcript.vtt', VTT)).toBe('Pat Agent: Hi Sam, thanks for hopping on. Do you have your letter handy?\nSam Member: Yes I do.');
  });
  it('keeps a .txt as it is, and reads <v> voice tags', () => {
    expect(transcriptText('captions.txt', '﻿Hello there\r\n')).toBe('Hello there');
    expect(transcriptText('a.vtt', 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n<v Sam Member>Sounds good</v>\n')).toBe('Sam Member: Sounds good');
  });
});

describe('zoom', () => {
  it('signs the sign-in state and refuses a changed or old one', () => {
    const now = Date.UTC(2026, 11, 7, 23);
    const s = makeState('adrian', now);
    expect(readState(s, now + 60_000)).toBe('adrian');
    expect(readState(s.replace('adrian', 'george'), now)).toBeNull();
    expect(readState(s, now + 16 * 60_000)).toBeNull();
  });
  it('finds the transcript file and the appointment it was for', () => {
    const m = { uuid: 'ab/C+d==', id: 1, recording_files: [{ file_type: 'MP4', download_url: 'x' }, { file_type: 'TRANSCRIPT', download_url: 'y', status: 'completed' }] };
    expect(transcriptFile(m)?.download_url).toBe('y');
    expect(zoomEventId(m)).toBe('zoom-abCd');
    const t = Date.UTC(2026, 11, 7, 23);
    expect(apptNear(t + 10 * 60_000, [{ at: t - 60 * 60_000, id: 'a' }, { at: t, id: 'b' }])?.id).toBe('b');
    expect(apptNear(t + 50 * 60_000, [{ at: t, id: 'b' }])).toBeNull();
  });
});
