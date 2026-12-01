// What a Twilio error code means, in plain words, with what to do about it (George, 2026-11-28).
// Shown in the calling banner instead of "UnknownError (31000): General Error".

const TEXT: Record<number, string> = {
  // connection between this computer and Twilio
  31000: 'Lost the connection to Dispatch calling for a moment. Reconnecting… If it keeps happening, check your internet.',
  31005: 'Lost the connection to Dispatch calling for a moment. Reconnecting… If it keeps happening, check your internet.',
  31009: "Can't reach Dispatch calling. Check your internet, then try again.",
  53000: 'Lost the connection to Dispatch calling for a moment. Reconnecting…',
  53405: 'The call could not connect over your network. Try again; if it keeps happening, restart the browser or try another network.',
  31003: 'The call could not connect over your network. Try again; if it keeps happening, restart the browser.',
  // microphone and headset
  31201: "Your microphone isn't working in the browser. Check the headset is plugged in, then reload Dispatch.",
  31208: 'The browser blocked your microphone. Click the lock or mic icon in the address bar, allow the microphone, then call again.',
  31401: 'The browser blocked your microphone. Click the lock or mic icon in the address bar, allow the microphone, then call again.',
  31402: "No microphone found. Plug in your headset, then reload Dispatch.",
  // the Twilio account itself
  31203: "Twilio has voice calls turned off on George's account. Switch calling to Telnyx in Settings until Twilio turns voice back on.",
  // sign-in pass for calling
  20101: 'Your calling sign-in ran out. Reload Dispatch (Ctrl+Shift+R).',
  20104: 'Your calling sign-in ran out. Reload Dispatch (Ctrl+Shift+R).',
  31204: 'Your calling sign-in ran out. Reload Dispatch (Ctrl+Shift+R).',
  31205: 'Your calling sign-in ran out. Reload Dispatch (Ctrl+Shift+R).',
  // the other end
  31404: "That number doesn't exist. Mark it Bad number.",
  31480: "The person's phone is off or out of service right now. Try again later.",
  31486: 'The line is busy. Try again in a few minutes.',
  31603: 'The call was declined.',
  // reported by Twilio's servers (Debugger)
  13224: "That number doesn't exist or is disconnected. Mark it Bad number.",
  13227: "That's not a US number (Puerto Rico, Canada or the Caribbean), so Dispatch can't call it.",
  13214: "Dispatch's caller ID number was refused. Tell George.",
  11200: 'Dispatch was slow to answer Twilio. Try the call again.',
  21215: "That's not a US number, so Dispatch can't call it.",
};

/** The plain message for an error from the calling library (an object with code and message), or its own text. */
export function callErrorText(e: unknown, fallback = 'Calling stopped working'): string {
  const o = e as { code?: number; message?: string } | null;
  const code = Number(o?.code) || Number(String(o?.message ?? '').match(/\((\d{5})\)/)?.[1]) || 0;
  if (code && TEXT[code]) return `${TEXT[code]} (code ${code})`;
  return o?.message || fallback;
}

/** True for a dropped connection that fixes itself by reconnecting. */
export const isDropped = (e: unknown) => {
  const o = e as { code?: number; message?: string } | null;
  const code = Number(o?.code) || Number(String(o?.message ?? '').match(/\((\d{5})\)/)?.[1]) || 0;
  return [31000, 31005, 31009, 53000].includes(code);
};
