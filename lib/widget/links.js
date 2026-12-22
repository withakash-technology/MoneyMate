// The widget's buttons. `from=widget` marks them so a cold start can be handled.
export const widgetLink = (type) => `moneymate://add-transaction?type=${type}&from=widget`;

// Returns 'expense' | 'income' for a widget button link, otherwise null.
export const parseWidgetLink = (url) => {
  const match = /^moneymate:\/{2,3}add-transaction\?(.*)$/.exec(url || '');
  if (!match) return null;
  const params = match[1].split('&');
  if (!params.includes('from=widget')) return null;
  return params.includes('type=income') ? 'income' : 'expense';
};
