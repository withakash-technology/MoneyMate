import React, { useState } from 'react';
import Input from '../../ui/Input';
import ChipRow from './ChipRow';
import Result from './Result';
import { UNITS, convert, formatNumber, parseNumber } from '../../../lib/tools/calculators';

const CATEGORIES = [
  { value: 'length', label: 'Length' },
  { value: 'weight', label: 'Weight' },
  { value: 'temperature', label: 'Temperature' },
];
const DEFAULT_UNIT = { length: 'ft', weight: 'kg', temperature: 'c', land: 'shotok' };

// Type one value, see it in every other unit of the category. With `category`
// fixed (land) the category chips are hidden.
const Converter = ({ category: fixed, note }) => {
  const [picked, setPicked] = useState('length');
  const [unit, setUnit] = useState(DEFAULT_UNIT);
  const [text, setText] = useState('');

  const category = fixed || picked;
  const from = unit[category];
  const units = UNITS[category];
  const value = parseNumber(text);
  const negative = value != null && value < 0 && category !== 'temperature';
  const ok = value != null && !negative;

  return (
    <>
      {fixed ? null : <ChipRow options={CATEGORIES} value={category} onChange={setPicked} />}
      <ChipRow label="From" options={units.map((u) => ({ value: u.id, label: u.label }))} value={from} onChange={(id) => setUnit({ ...unit, [category]: id })} />
      <Input
        label="Value" variant="surface" keyboardType={category === 'temperature' ? 'numeric' : 'decimal-pad'}
        value={text} onChangeText={setText}
        error={text && !ok && text !== '-' ? 'Enter a valid number' : null}
      />
      <Result
        title="Equals"
        rows={ok ? units.filter((u) => u.id !== from).map((u) => ({ label: u.label, value: formatNumber(convert(category, value, from, u.id)) })) : []}
        note={ok ? note : [note, 'Enter a value to convert.'].filter(Boolean).join(' ')}
      />
    </>
  );
};

export default Converter;
