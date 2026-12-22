// Every tool shown on the Tools tab. The screen for a tool is app/tools/<slug>.js
export const TOOL_GROUPS = [
  {
    title: 'Money and home',
    tools: [
      { slug: 'bazar', title: 'Bazar list', icon: 'cart-outline' },
      { slug: 'bills-vault', title: 'Bill vault', icon: 'file-tray-full-outline' },
      { slug: 'household', title: 'Bua, driver, tutor', icon: 'people-outline' },
      { slug: 'mess', title: 'Mess and tour', icon: 'restaurant-outline' },
      { slug: 'calculators', title: 'Calculators', icon: 'calculator-outline' },
      { slug: 'jakat', title: 'Jakat', icon: 'moon-outline' },
    ],
  },
  {
    title: 'Reminders',
    tools: [
      { slug: 'notes', title: 'Notes', icon: 'document-text-outline' },
      { slug: 'medicine', title: 'Medicine', icon: 'medkit-outline' },
      { slug: 'documents', title: 'Document expiry', icon: 'card-outline' },
      { slug: 'warranty', title: 'Warranty box', icon: 'shield-checkmark-outline' },
      { slug: 'countdown', title: 'Countdown', icon: 'hourglass-outline' },
    ],
  },
  {
    title: 'Daily life',
    tools: [
      { slug: 'namaz', title: 'Namaz and Sehri', icon: 'time-outline' },
      { slug: 'metro-card', title: 'Metro card', icon: 'radio-outline' },
      { slug: 'metro-fare', title: 'Metro fare', icon: 'train-outline' },
      { slug: 'bike', title: 'Bike log', icon: 'bicycle-outline' },
      { slug: 'emergency', title: 'Emergency card', icon: 'call-outline' },
      { slug: 'widget', title: 'Home widget', icon: 'apps-outline' },
    ],
  },
];
