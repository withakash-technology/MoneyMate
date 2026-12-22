import React, { useState } from 'react';
import Input from '../../ui/Input';
import Result, { formatMinor } from './Result';
import { calculateEmi, parseNumber, MAX_MONTHS } from '../../../lib/tools/calculators';
import { parseAmountInput } from '../../../lib/money';

const Emi = ({ currency }) => {
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState('');
  const [months, setMonths] = useState('');

  const principalMinor = parseAmountInput(amount);
  const annualRate = parseNumber(rate);
  const n = parseNumber(months);
  const result = calculateEmi({ principalMinor, annualRate, months: n });

  return (
    <>
      <Input
        label="Loan amount" variant="surface" keyboardType="decimal-pad" value={amount} onChangeText={setAmount}
        error={amount && principalMinor == null ? 'Enter a valid amount' : null}
      />
      <Input
        label="Yearly interest rate (%)" variant="surface" keyboardType="decimal-pad" value={rate} onChangeText={setRate}
        error={rate && (annualRate == null || annualRate < 0 || annualRate > 100) ? 'Enter a rate from 0 to 100' : null}
      />
      <Input
        label="Number of months" variant="surface" keyboardType="number-pad" value={months} onChangeText={setMonths}
        error={months && (!Number.isInteger(n) || n < 1 || n > MAX_MONTHS) ? `Enter 1 to ${MAX_MONTHS} months` : null}
      />
      {result ? (
        <Result
          title="Monthly payment"
          headline={formatMinor(result.monthlyMinor, currency)}
          rows={[
            { label: 'Total interest', value: formatMinor(result.interestMinor, currency) },
            { label: 'Total to pay', value: formatMinor(result.totalMinor, currency), strong: true },
          ]}
          note="Reducing balance method. A lender's fees and rounding can change the figures slightly."
        />
      ) : (
        <Result title="Monthly payment" note="Enter the amount, rate and months. Use 0 for an interest-free instalment." />
      )}
    </>
  );
};

export default Emi;
