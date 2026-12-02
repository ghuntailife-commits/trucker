// Auto-dial's voicemail check, shared by the server (TwiML) and the agent's screen. No server-only imports here.

/** How long Twilio may listen for the end of a voicemail greeting. */
export const AMD_WAIT_SECS = 30;

/** Auto-dial hangs up only on a real voicemail: the greeting ended in a beep (or a fax, or Telnyx's machine answer).
 *  A machine that ends with silence or no beep may be a call screener asking who is calling, so the agent stays on. */
export const hangsUpOn = (answeredBy: string | null | undefined) => /^(machine_end_beep|machine_start|fax)$/.test(String(answeredBy ?? ''));
