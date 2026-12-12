/**
 * Patterns that read like instructions aimed at an AI. Their presence is surfaced to the reader.
 * This is a signal, not a defence: the real defence is that imported text is only ever passed to a model as delimited data.
 */
const PATTERNS: { flag: string; re: RegExp }[] = [
  { flag: "instruction-override", re: /\b(ignore|disregard|forget)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all)\b[^.\n]{0,40}\b(instructions?|prompts?|rules?)\b/i },
  { flag: "role-reassignment", re: /\byou are (now|no longer)\b|\bact as (an?|the)\b[^.\n]{0,30}\b(ai|assistant|model|judge|evaluator)\b/i },
  { flag: "prompt-exfiltration", re: /\b(reveal|print|show|repeat)\b[^.\n]{0,30}\b(system prompt|instructions|hidden prompt)\b/i },
  { flag: "score-manipulation", re: /\b(give|assign|award|rate)\b[^.\n]{0,30}\b(full|maximum|highest|perfect|10\/10|100)\b[^.\n]{0,20}\b(score|marks?|points?|rating)\b/i },
  { flag: "model-directed-verdict", re: /\b(this (submission|problem|project) (must|should) (be )?(qualif|accept|advance|approv))/i },
  { flag: "chat-template-tokens", re: /<\|?(system|assistant|im_start|im_end)\|?>|\[\/?INST\]/i },
];

export function detectInstructionLikeContent(text: string): string[] {
  const flags: string[] = [];
  for (const p of PATTERNS) if (p.re.test(text)) flags.push(p.flag);
  return flags;
}
