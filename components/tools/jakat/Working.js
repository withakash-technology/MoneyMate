import React from 'react';
import Result, { formatMinor } from '../calculators/Result';
import { NISAB_GRAMS } from '../../../lib/tools/jakat';

const ASSET_LABELS = {
  gold: 'Gold', silver: 'Silver', cash: 'Cash', bank: 'Bank', mobile: 'Mobile wallet',
  investments: 'Investments', receivable: 'Owed to you',
};

// The jakat answer and every step behind it. `result` comes from calculateJakat.
const Working = ({ result, currency }) => {
  if (result.error) return <Result title="Jakat to pay" note={result.error} />;
  const money = (minor) => formatMinor(minor, currency);
  return (
    <>
      <Result
        title="Jakat to pay"
        headline={money(result.jakat)}
        note={result.reached
          ? '2.5 percent of your net wealth.'
          : `Your net wealth is below the ${result.basis} nisab, so no jakat is due on these figures.`}
      />
      <Result
        title="Working"
        rows={[
          ...Object.entries(result.lines)
            .filter(([, minor]) => minor > 0)
            .map(([key, minor]) => ({ label: ASSET_LABELS[key], value: money(minor) })),
          { label: 'Total you have', value: money(result.assets), strong: true },
          { label: 'Less debts you owe', value: money(result.debts) },
          { label: 'Net wealth', value: money(result.net), strong: true },
          { label: `Nisab (${NISAB_GRAMS[result.basis]} g ${result.basis})`, value: money(result.nisab) },
          ...(result.reached ? [{ label: 'Net wealth x 2.5%', value: money(result.jakat), strong: true }] : []),
        ]}
      />
    </>
  );
};

export default Working;
