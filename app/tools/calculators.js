import React, { useState } from 'react';
import { View } from 'react-native';
import { ToolScreen } from '../../components/tools/ToolKit';
import ChipRow from '../../components/tools/calculators/ChipRow';
import Emi from '../../components/tools/calculators/Emi';
import Discount from '../../components/tools/calculators/Discount';
import Converter from '../../components/tools/calculators/Converter';
import { useData } from '../../context/data/DataProvider';

const TABS = [
  { value: 'emi', label: 'EMI' },
  { value: 'discount', label: 'Discount' },
  { value: 'units', label: 'Units' },
  { value: 'land', label: 'Land' },
];

const LAND_NOTE = 'Standard sizes: 1 katha = 720 sq ft, 1 bigha = 20 katha, 1 shotok = 435.6 sq ft. Local katha and bigha sizes vary, so check the size used in your area.';

export default function CalculatorsScreen() {
  const { settings } = useData();
  const [tab, setTab] = useState('emi');

  // All tabs stay mounted so typed values survive switching between them.
  const panel = (value, child) => <View style={tab === value ? null : { display: 'none' }}>{child}</View>;

  return (
    <ToolScreen title="Calculators">
      <ChipRow options={TABS} value={tab} onChange={setTab} />
      {panel('emi', <Emi currency={settings.currency} />)}
      {panel('discount', <Discount currency={settings.currency} />)}
      {panel('units', <Converter />)}
      {panel('land', <Converter category="land" note={LAND_NOTE} />)}
    </ToolScreen>
  );
}
