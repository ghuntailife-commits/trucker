import { describe, expect, it } from 'vitest';
import { answerCard, rebuttalCard } from '../src/arc/kb';
import { shownSoFar } from '../app/ui/arc';

const ANSWER = `VERDICT: Need more info\nLIKELY: Standard\nOzempic alone doesn't trial him [1].\nLIMITS: Diabetes: $20,000 face amount max [2] | No ADB [2]\nDECIDE: What is the heart pill called? || Metoprolol => Standard || Nadolol => Trial\nSTANDARD IF:\n- Blood pressure only [1]\nTRIAL IF:\n- Nadolol [1]\nDECLINE IF:\n- Heart attack in the last 6 months [4]\nMORE\nUpload as an automatic trial [5].\nNEXT: Which questionnaire? | What about insulin?\nNOT_IN_GUIDES`;
const REB = `KEY: Agree first.\nAPPROACH: The low-pressure one (Dispatch / our team)\nSAY: "Absolutely. Fair enough?" [1]\nWHY: It agrees first.`;

describe('Spotter answer shown while it is written', () => {
  it('every partial answer can be drawn, and the follow-up line and flag never show', () => {
    for (const full of [ANSWER, REB]) for (let i = 1; i <= full.length; i += 7) {
      const t = shownSoFar(full.slice(0, i));
      expect(() => { answerCard(t); rebuttalCard(t); }).not.toThrow();
      expect(t).not.toMatch(/NEXT:|NOT_IN_GUIDES/);
    }
    expect(shownSoFar(ANSWER)).toMatch(/automatic trial \[5\]\.$/);
  });
});
