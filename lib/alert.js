// Drop-in replacement for React Native's Alert.alert, drawn with the app's
// own theme instead of the system dialog. DialogHost (mounted once in the
// root layout) listens and renders it.
let current = null;
const listeners = new Set();

const emit = () => listeners.forEach((cb) => cb(current));

export const subscribeAlert = (cb) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export const closeAlert = (result) => {
  const active = current;
  current = null;
  emit();
  if (active?.resolve) active.resolve(result);
};

export const Alert = {
  alert(title, message, buttons = [{ text: 'OK' }]) {
    const list = buttons && buttons.length ? buttons : [{ text: 'OK' }];
    current = { title, message, buttons: list };
    emit();
    // Button onPress callbacks run exactly like Alert.alert: after the dialog closes.
    current.onPick = (btn) => {
      closeAlert(btn);
      if (btn?.onPress) btn.onPress();
    };
  },
};

export const getActiveAlert = () => current;
