// Auto-dial's voicemail check, shared by the server (TwiML) and the agent's screen. No server-only imports here.

/** How long Twilio may listen for the end of a voicemail greeting. */
export const AMD_WAIT_SECS = 30;

/** Auto-dial hangs up on a voicemail: the greeting ended in a beep, or ended with no beep Twilio could hear
 *  (machine_end_other: most of the voicemails it missed, George 2026-12-02), or a fax, or Telnyx's machine answer.
 *  A machine that ends in silence is likely a call screener waiting for the caller to speak, so the agent stays on;
 *  and once the agent has really talked (to a screener), auto-dial leaves the call alone whatever Twilio says. */
export const hangsUpOn = (answeredBy: string | null | undefined) => /^(machine_end_beep|machine_end_other|machine_start|fax)$/.test(String(answeredBy ?? ''));

/** The agent's microphone level that counts as talking (0 to 1). */
export const SPEAKING = 0.12;
/** Seconds of the agent talking that mean a real conversation (with a screener or the person). A "hello?" into a
 *  voicemail greeting is about a second, which used to stop the hang-up (George, 2026-12-02); answering a screener's
 *  "say your name and why you're calling" is several. */
export const AGENT_SPOKE_SECS = 3;
/** Speech is counted in quarter seconds, so it doesn't matter how often the phone reports the mic level. */
export const SPEECH_SLICE_MS = 250;
export const spokeSecs = (slices: Set<number>) => slices.size * SPEECH_SLICE_MS / 1000;
