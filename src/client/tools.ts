// The assessment tools the OT can record scores for: the 17 score tools in
// the research guide's table of main OT tools (its two goal tools, COPM and
// GAS, have their own place under Goals). Each entry holds the tool's name,
// edition and the age range the guide gives, and nothing else: the app ships
// no norms, conversion tables, descriptor tables or test question text. The
// OT scores in the publisher's tool and types the results.
//
// Ages are in completed months. A range the guide writes in whole years, such
// as "5–18", runs to the last month of its final year (18;11), as the guide's
// own "4:0–25:11" style does where it is spelled out.

export interface Tool {
  id: string;
  name: string;
  edition: string;
  /** The age range as the research guide writes it. */
  ages: string;
  minMonths: number;
  /** Null when the range has no upper end. */
  maxMonths: number | null;
}

const y = (years: number, months = 0) => years * 12 + months;

export const TOOLS: readonly Tool[] = [
  { id: 'pdms-3', name: 'PDMS-3', edition: 'Third edition', ages: 'birth to 5;11', minMonths: 0, maxMonths: y(5, 11) },
  { id: 'bayley-4', name: 'Bayley-4 A&NZ', edition: 'Fourth edition, Australian and New Zealand', ages: '1 to 42 months', minMonths: 1, maxMonths: 42 },
  { id: 'mabc-3', name: 'Movement ABC-3', edition: 'Third edition', ages: '3;0 to 25;11', minMonths: y(3), maxMonths: y(25, 11) },
  { id: 'bot-3', name: 'BOT-3', edition: 'Third edition', ages: '4;0 to 25;11', minMonths: y(4), maxMonths: y(25, 11) },
  { id: 'dcdq-07', name: "DCDQ'07", edition: '2007 revision', ages: '5;0 to 15;11', minMonths: y(5), maxMonths: y(15, 11) },
  { id: 'beery-vmi-6', name: 'Beery VMI-6', edition: 'Sixth edition', ages: '2;0 and up', minMonths: y(2), maxMonths: null },
  { id: 'dtvp-3', name: 'DTVP-3', edition: 'Third edition', ages: '4;0 to 12;11', minMonths: y(4), maxMonths: y(12, 11) },
  { id: 'dash-2', name: 'DASH-2', edition: 'Second edition', ages: '8;0 to 25;11', minMonths: y(8), maxMonths: y(25, 11) },
  { id: 'sp-2', name: 'Sensory Profile 2', edition: 'Second edition', ages: 'birth to 14;11', minMonths: 0, maxMonths: y(14, 11) },
  { id: 'spm-2', name: 'SPM-2', edition: 'Second edition', ages: '4 months to 87;11', minMonths: 4, maxMonths: y(87, 11) },
  { id: 'easi', name: 'EASI', edition: 'Open-access, no edition number', ages: '3;0 to 12;11', minMonths: y(3), maxMonths: y(12, 11) },
  { id: 'vineland-3', name: 'Vineland-3', edition: 'Third edition', ages: 'birth to 90;11', minMonths: 0, maxMonths: y(90, 11) },
  { id: 'abas-3', name: 'ABAS-3', edition: 'Third edition', ages: 'all ages', minMonths: 0, maxMonths: null },
  { id: 'pedi-cat', name: 'PEDI-CAT', edition: 'Computer adaptive test', ages: 'birth to 20;11', minMonths: 0, maxMonths: y(20, 11) },
  { id: 'brief-2', name: 'BRIEF2', edition: 'Second edition', ages: '5;0 to 18;11', minMonths: y(5), maxMonths: y(18, 11) },
  { id: 'brief-2a', name: 'BRIEF2A', edition: 'Second edition, adult', ages: '18;0 and up', minMonths: y(18), maxMonths: null },
  { id: 'austoms-ot', name: 'AusTOMs-OT', edition: 'Australian Therapy Outcome Measures for OT', ages: 'any age', minMonths: 0, maxMonths: null },
];

export function toolById(id: string): Tool | undefined {
  return TOOLS.find((t) => t.id === id);
}
