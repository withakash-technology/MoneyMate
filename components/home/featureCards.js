import React from 'react';
import WalletStrip from '../wallets/WalletStrip';
import DebtsCard from '../debts/DebtsCard';
import UpcomingBillsCard from '../bills/UpcomingBillsCard';
import SmsBanner from '../sms/SmsBanner';

// Cards other features show on Home, in order. Each is a component that
// renders null when it has nothing to show. Each feature owns its component
// file; do not edit this list.
export const HOME_CARDS = [SmsBanner, WalletStrip, UpcomingBillsCard, DebtsCard];

export const HomeFeatureCards = () => (
  <>
    {HOME_CARDS.map((Card, i) => (
      <Card key={i} />
    ))}
  </>
);
