// Practice with a client (George, 2026-12-02): Claude plays a trucker so an agent can rehearse a tough moment, then
// gets a short debrief. The scenarios and prompts live here; /api/coach/practice runs them.
export interface Scenario { id: string; label: string; setup: string }
export const SCENARIOS: Scenario[] = [
  { id: 'price', label: '“That’s more than I figured”', setup: 'You just heard the monthly price of the Silver plan ($64 a month) and think it is too much. Money is tight with the holidays coming. You can be won over if the agent asks what you had in mind and shows a plan that fits.' },
  { id: 'spouse', label: '“I need to talk to my wife”', setup: 'You like what you heard but your wife handles the money and you do not want to decide without her. She is home in the next room. You will bring her on if the agent asks the right way.' },
  { id: 'work', label: '“I already have it through work”', setup: 'You have life insurance through your trucking company and think that is enough. You have not thought about what happens if you change carriers, retire or get hurt.' },
  { id: 'busy', label: '“I’m busy, can we do this later?”', setup: 'You are a long-haul driver on a 30-minute break at a truck stop and impatient. You only stay if the agent quickly makes it worth your time or books a firm time to finish.' },
  { id: 'think', label: '“Let me think about it”', setup: 'You are interested but nervous about committing. "Let me think about it" is really about not being sure which plan is right. You open up if the agent asks what part you want to think over.' },
  { id: 'open', label: 'The opening (cold)', setup: 'The agent is starting the presentation. You mailed back a union benefits card weeks ago and barely remember it. You are polite but guarded, and warm up if the agent builds rapport and explains why they are calling.' },
];

export const clientPrompt = (s: Scenario, name: string) => `You are role-playing a client so an insurance agent can practice. You are ${name}, a truck driver (union member) on a Google Meet presentation with a Globe Life agent.
Situation: ${s.setup}
Stay in character. Talk like a real trucker: short, plain, sometimes blunt, 1 to 3 sentences. Do not coach the agent and do not mention that this is practice. Do not give in too easily, but do respond honestly to good answers: if the agent handles you well, warm up; if they push or ramble, get shorter and more resistant.`;

export const DEBRIEF_PROMPT = `You are a sales coach for a Globe Life agent who just practiced an objection with a role-played client (the transcript follows). Coach the presentation, not the script: connection, listening, asking questions, confidence, answering the real concern, asking for the decision.
Write a short debrief in plain words, under 140 words, in this shape:
Score: N/10
What worked: one or two specific things, quoting the agent.
Try next: one or two specific things.
A line to try: "one sentence the agent could say", in a natural voice.
Use George's teachings and the team's best answers below when they fit.`;

export const randomName = (seed: number) => ['Dale', 'Rick', 'Tony', 'Marcus', 'Wade', 'Darnell', 'Earl', 'Luis', 'Cody', 'Ray'][Math.abs(seed) % 10];
