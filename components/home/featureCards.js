import React from 'react';
import WalletStrip from '../wallets/WalletStrip';
import UpcomingBillsCard from '../bills/UpcomingBillsCard';

// Cards other features show on Home, in order. Each is a component that
// renders null when it has nothing to show. Each feature owns its component
// file; do not edit this list.
// Dena-Paona is deliberately not here: it is a separate vault, opened from its
// own button, and never mixed into the money summary.
export const HOME_CARDS = [WalletStrip, UpcomingBillsCard];

export const HomeFeatureCards = () => (
  <>
    {HOME_CARDS.map((Card, i) => (
      <Card key={i} />
    ))}
  </>
);
