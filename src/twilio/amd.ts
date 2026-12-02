// Auto-dial's voicemail check, shared by the server (TwiML) and the agent's screen. No server-only imports here.

/** How long Twilio may listen for the end of a voicemail greeting. */
export const AMD_WAIT_SECS = 30;

/** Auto-dial hangs up only on a real voicemail: the greeting ended in a beep (or a fax, or Telnyx's machine answer).
 *  A machine that ends with silence or no beep may be a call screener asking who is calling, so the agent stays on. */
export const hangsUpOn = (answeredBy: string | null | undefined) => /^(machine_end_beep|machine_start|fax)$/.test(String(answeredBy ?? ''));

/** The agent's microphone level that counts as talking (0 to 1), and how many volume readings above it (about 20 a
 *  second) mean the agent has really spoken, not a cough: after that auto-dial leaves the call alone. */
export const SPEAKING = 0.12;
export const AGENT_SPOKE = 15;
