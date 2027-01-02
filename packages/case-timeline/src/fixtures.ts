import { writeSimplePdf } from '@knolo/ingest-pdf';

export type SyntheticStatementFixtureV1 = {
  name: string;
  layout: 'riverbend' | 'northstar';
  pdf: Uint8Array;
  expected: Array<{
    date: string;
    amountCents: number;
    direction: 'debit' | 'credit';
    payee: string;
    amountText: string;
  }>;
};

function pad(text: string, width: number): string {
  return text.length >= width
    ? text
    : `${text}${' '.repeat(width - text.length)}`;
}

export function riverbendJanuaryPdf(): Uint8Array {
  return writeSimplePdf([
    {
      lines: [
        'RIVERBEND COMMUNITY BANK',
        'Account: ****4412',
        'Statement period: 2026-01-01 to 2026-01-31',
        'Page 1 of 2',
        '',
        'Date        Description                         Amount      Balance',
        '01/03/2026  OPENING BALANCE                                  2500.00',
        `${pad('01/04/2026', 12)}${pad('ACME PHARMACY', 36)}${pad('-38.12', 12)}2461.88`,
        `${pad('01/06/2026', 12)}${pad('SOCIAL SECURITY', 36)}${pad('812.00', 12)}3273.88`,
        `${pad('01/12/2026', 12)}${pad('CITY UTILITIES', 36)}${pad('-94.10', 12)}3179.78`,
      ],
    },
    {
      lines: [
        'RIVERBEND COMMUNITY BANK',
        'Account: ****4412',
        'Page 2 of 2',
        '',
        'Date        Description                         Amount      Balance',
        `${pad('01/18/2026', 12)}${pad('GROCERY MART', 36)}${pad('-42.18', 12)}3137.60`,
        `${pad('01/22/2026', 12)}${pad('CHECK 1041', 36)}${pad('-200.00', 12)}2937.60`,
      ],
    },
  ]);
}

export function northstarJanuaryPdf(): Uint8Array {
  return writeSimplePdf([
    {
      lines: [
        'NORTHSTAR CREDIT UNION',
        'Member account 7781-0092',
        'Period 01 Jan 2026 - 31 Jan 2026',
        'Page 1 of 1',
        '',
        'Posted      Type  Amount     Payee                         Balance',
        `${'2026-01-05'}  W     ${pad('55.00', 10)} ${pad('HARBOR CLINIC', 29)} 1845.00`,
        `${'2026-01-09'}  D     ${pad('120.00', 10)} ${pad('FAMILY TRANSFER', 29)} 1965.00`,
        `${'2026-01-20'}  W     ${pad('19.47', 10)} ${pad('CORNER MARKET', 29)} 1945.53`,
      ],
    },
  ]);
}

export function riverbendGappedPdf(): Uint8Array {
  return writeSimplePdf([
    {
      lines: [
        'RIVERBEND COMMUNITY BANK',
        'Account: ****5520',
        'Statement period: 2026-02-01 to 2026-02-28',
        'Page 1 of 3',
        '',
        'Date        Description                         Amount      Balance',
        `${pad('02/02/2026', 12)}${pad('PENSION DEPOSIT', 36)}${pad('900.00', 12)}1900.00`,
        `${pad('02/04/2026', 12)}${pad('RENT PAYMENT', 36)}${pad('-700.00', 12)}1200.00`,
      ],
    },
    {
      lines: [
        'RIVERBEND COMMUNITY BANK',
        'Account: ****5520',
        'Page 3 of 3',
        '',
        'Date        Description                         Amount      Balance',
        `${pad('02/20/2026', 12)}${pad('PHARMACY COPAY', 36)}${pad('-25.00', 12)}1100.00`,
      ],
    },
  ]);
}

export function syntheticFixtures(): SyntheticStatementFixtureV1[] {
  return [
    {
      name: 'riverbend-january',
      layout: 'riverbend',
      pdf: riverbendJanuaryPdf(),
      expected: [
        {
          date: '2026-01-04',
          amountCents: 3812,
          direction: 'debit',
          payee: 'ACME PHARMACY',
          amountText: '-38.12',
        },
        {
          date: '2026-01-06',
          amountCents: 81200,
          direction: 'credit',
          payee: 'SOCIAL SECURITY',
          amountText: '812.00',
        },
        {
          date: '2026-01-12',
          amountCents: 9410,
          direction: 'debit',
          payee: 'CITY UTILITIES',
          amountText: '-94.10',
        },
        {
          date: '2026-01-18',
          amountCents: 4218,
          direction: 'debit',
          payee: 'GROCERY MART',
          amountText: '-42.18',
        },
        {
          date: '2026-01-22',
          amountCents: 20000,
          direction: 'debit',
          payee: 'CHECK 1041',
          amountText: '-200.00',
        },
      ],
    },
    {
      name: 'northstar-january',
      layout: 'northstar',
      pdf: northstarJanuaryPdf(),
      expected: [
        {
          date: '2026-01-05',
          amountCents: 5500,
          direction: 'debit',
          payee: 'HARBOR CLINIC',
          amountText: '55.00',
        },
        {
          date: '2026-01-09',
          amountCents: 12000,
          direction: 'credit',
          payee: 'FAMILY TRANSFER',
          amountText: '120.00',
        },
        {
          date: '2026-01-20',
          amountCents: 1947,
          direction: 'debit',
          payee: 'CORNER MARKET',
          amountText: '19.47',
        },
      ],
    },
  ];
}
