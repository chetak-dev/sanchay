import { dayLabel, money, periodLabel, periodShort } from './model';

// WhatsApp texts in a devotional (ISKCON) tone. *text* is bold in WhatsApp.
const PRANAM = '\u{1F64F}';

export function rentReminder(org: string, name: string, monthlyRent: number, due: string[]) {
  return `Hare Krishna ${name} ji ${PRANAM}

Please accept our humble obeisances. All glories to Srila Prabhupada!

This is a gentle reminder from ${org} that your rent of *${money(due.length * monthlyRent)}* for *${due.map(periodShort).join(', ')}* is yet to be received. Kindly offer it at your earliest convenience.

Thank you for your kind cooperation. May Sri Sri Radha Krishna bless you and your family.

Your servants,
${org}`;
}

export function rentReceipt(org: string, name: string, p: { period: string; amount: number; mode: string; date: Date; receiptNo?: string }) {
  return `Hare Krishna ${name} ji ${PRANAM}

We have gratefully received *${money(p.amount)}* towards rent for *${periodLabel(p.period)}* (paid via ${p.mode} on ${dayLabel(p.date)}).${p.receiptNo ? `\nReceipt No. *${p.receiptNo}*` : ''}

Thank you for your sincere cooperation and service. May Sri Sri Radha Krishna always shower Their mercy upon you.

Your servants,
${org}
All glories to Srila Prabhupada!`;
}

export function rentStatement(org: string, name: string, lines: string[], pending: number) {
  return `Hare Krishna ${name} ji ${PRANAM}

Please find your rent statement from ${org}:

${lines.join('\n')}

${pending > 0 ? `Pending: *${money(pending)}*. Kindly offer it when convenient.` : 'All rent is received. Thank you for your kind cooperation.'}

Your servants,
${org}`;
}

/** Wraps a report summary shared with fellow devotees. */
export const reportShare = (body: string) => `Hare Krishna ${PRANAM}

${body}

All glories to Srila Prabhupada!`;
