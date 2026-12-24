// What each part of the presentation is for (from George's Hardcard & Catch-Up deck, as the scorecard reads it).
import type { PresStage } from '../meet/present';

export const STAGE_GUIDE: Record<PresStage, string> = {
  'Opening': 'Build rapport, ask them to grab a pen and take notes, and set the agenda and the time it takes.',
  'Grab your letter': 'Have them find the benefits letter they got, so the call is about something already theirs.',
  'Letter recap': 'Walk through what the letter says they have, in plain words.',
  'About Globe Life': 'Credibility: in business since 1900, more policyholders than almost anyone, an S&P 500 company, the sports partners.',
  'No-cost benefits': 'The free AD&D and member benefits. Tie them to their family so it feels real.',
  'Catch-up program': 'Explain the Catch-up program and who it helps.',
  'Freedom of Choice certificate': 'Funeral assignment, privacy and fast payout: the family chooses, not a funeral home.',
  'Whole life vs term': 'Whole life pays 100% of the time, term about 1%. Cash value and paid-up. Let this point land.',
  'Qualifying information': 'Age, family, job, income and current coverage, asked like a conversation.',
  'Benefit plans': 'Gold, Silver and Bronze options with prices. Offer a choice, then be quiet after the price.',
  'Health questions': 'Quick yes or no health questions, plus doctor and medications.',
  'DocuSign': 'The application and signature, then ask for referrals while they are excited.',
};

/** A line to rehearse for each part, shown on My Coach when that part is the one to practice (polish 2026-12-24, D3).
 * Assumptive wording on purpose: George says assumptive language matters most on the presentation and the close. */
export const STAGE_PRACTICE: Record<PresStage, string> = {
  'Opening': 'Here’s what we’re going to do. Grab a pen and paper for me, there are a couple of numbers you’ll want to write down, and this takes about 20 minutes.',
  'Grab your letter': 'Go ahead and grab the letter you got in the mail. Let me know when you have it in front of you.',
  'Letter recap': 'So this letter is about benefits you already have through the union. Let’s go over what’s on it so you know exactly what’s yours.',
  'About Globe Life': 'Globe Life has been doing this since 1900, and more families are covered with them than almost anyone. You’ve probably seen the name at the ballpark.',
  'No-cost benefits': 'This AD&D benefit costs you nothing. If something happened on the road tomorrow, who in your family would this go to?',
  'Catch-up program': 'The Catch-up program is for people who never had the chance to get coverage set up. That’s exactly why I’m going over it with you today.',
  'Freedom of Choice certificate': 'With this certificate your family decides, not the funeral home. It stays private and it pays fast.',
  'Whole life vs term': 'Which expenses would your family still have after the term ends?',
  'Qualifying information': 'Tell me a little about the family. Who would be depending on you if something happened?',
  'Benefit plans': 'Here are your three options. Which one fits your family best, the Gold or the Silver? (Then stop talking.)',
  'Health questions': 'Now I’m going to run you through a few quick health questions to see if you even qualify. Just yes or no.',
  'DocuSign': 'I’m sending the application to your email now. Let me know when it pops up, and we’ll knock it out together.',
};
