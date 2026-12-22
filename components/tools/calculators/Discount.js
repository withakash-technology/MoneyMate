import React, { useState } from 'react';
import Input from '../../ui/Input';
import Result, { formatMinor } from './Result';
import { calculateDiscount, parsePercent } from '../../../lib/tools/calculators';
import { parseAmountInput } from '../../../lib/money';

const percentError = (text) => (parsePercent(text) == null ? 'Enter a percent from 0 to 100' : null);

const Discount = ({ currency }) => {
  const [price, setPrice] = useState('');
  const [percent, setPercent] = useState('');
  const [second, setSecond] = useState('');
  const [vat, setVat] = useState('');

  const priceMinor = parseAmountInput(price);
  const percents = [percent, second, vat].map(parsePercent);
  const result = priceMinor != null && percents.every((p) => p != null)
    ? calculateDiscount({ priceMinor, percent: percents[0], secondPercent: percents[1], vatPercent: percents[2] })
    : null;

  return (
    <>
      <Input
        label="Price" variant="surface" keyboardType="decimal-pad" value={price} onChangeText={setPrice}
        error={price && priceMinor == null ? 'Enter a valid amount' : null}
      />
      <Input label="Discount (%)" variant="surface" keyboardType="decimal-pad" value={percent} onChangeText={setPercent} error={percentError(percent)} />
      <Input label="Second discount (%), optional" variant="surface" keyboardType="decimal-pad" value={second} onChangeText={setSecond} error={percentError(second)} />
      <Input label="VAT (%), optional" variant="surface" keyboardType="decimal-pad" value={vat} onChangeText={setVat} error={percentError(vat)} />
      {result ? (
        <Result
          title="You pay"
          headline={formatMinor(result.payMinor, currency)}
          rows={[
            { label: 'Discount', value: formatMinor(result.firstMinor, currency) },
            ...(result.secondMinor ? [{ label: 'Second discount', value: formatMinor(result.secondMinor, currency) }] : []),
            { label: 'You save', value: formatMinor(result.savedMinor, currency), strong: true },
            ...(result.vatMinor ? [{ label: 'VAT added', value: formatMinor(result.vatMinor, currency) }] : []),
          ]}
          note="The second discount applies to the already reduced price. VAT is added last."
        />
      ) : (
        <Result title="You pay" note="Enter a price and a discount." />
      )}
    </>
  );
};

export default Discount;
