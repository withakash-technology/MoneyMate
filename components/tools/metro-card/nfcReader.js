import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';
import { CardError, hexToBytes, readHistory } from '../../../lib/tools/metro-card';
import { logError } from '../../../lib/log';

// The NFC module is missing in Expo Go and throws as soon as it is imported.
// Check that it exists before requiring it: outside app start-up Metro reports a
// failing require as a fatal error, which try/catch does not stop.
let library; // undefined = not tried, null = unavailable
const loadNfc = () => {
  if (library !== undefined) return library;
  library = null;
  if (Platform.OS !== 'android') return library;
  if (!(TurboModuleRegistry?.get?.('NfcManager') || NativeModules?.NfcManager)) return library;
  try {
    library = require('react-native-nfc-manager');
  } catch (e) {
    logError('metroCard.load', e);
  }
  return library;
};

// 'unavailable' | 'unsupported' | 'off' | 'ready' | 'error'
export const getNfcState = async () => {
  const lib = loadNfc();
  if (!lib) return 'unavailable';
  const nfc = lib.default;
  try {
    if (!(await nfc.isSupported())) return 'unsupported';
    await nfc.start();
    return (await nfc.isEnabled()) ? 'ready' : 'off';
  } catch (e) {
    logError('metroCard.state', e);
    return 'error';
  }
};

export const openNfcSettings = async () => {
  try {
    await loadNfc()?.default.goToNfcSetting();
  } catch (e) {
    logError('metroCard.settings', e);
  }
};

let current = null; // the scan in progress
let closing = Promise.resolve();

const release = (nfc) => nfc.cancelTechnologyRequest().catch((e) => logError('metroCard.release', e));

export const cancelScan = () => {
  if (!current) return;
  current.cancelled = true;
  current = null;
  closing = release(loadNfc().default);
};

// Waits for a card, reads its history and returns the summary. Rejects with CardError.
export const scanCard = async () => {
  const lib = loadNfc();
  if (!lib) throw new CardError('unavailable');
  const { default: nfc, NfcTech, NfcAdapter } = lib;
  if (current) current.cancelled = true;
  const scan = { cancelled: false };
  current = scan;
  const stopIfCancelled = () => { if (scan.cancelled) throw new CardError('cancelled'); };

  try {
    await closing;
    await nfc.cancelTechnologyRequest({ delayMsAndroid: 0 }); // clear any leftover request
    stopIfCancelled();
    // Other card types are listened for too, so we can say "not a metro card".
    const tech = await nfc.requestTechnology([NfcTech.NfcF, NfcTech.NfcA, NfcTech.NfcB, NfcTech.NfcV], {
      isReaderModeEnabled: true,
      readerModeFlags:
        NfcAdapter.FLAG_READER_NFC_F | NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B
        | NfcAdapter.FLAG_READER_NFC_V | NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK,
      readerModeDelay: 10,
    });
    stopIfCancelled();
    if (!tech) throw new CardError('lost'); // found, but gone before we could connect
    if (tech !== NfcTech.NfcF) throw new CardError('unknown');
    const tag = await nfc.getTag();
    const summary = await readHistory((bytes) => nfc.transceive(bytes), hexToBytes(tag?.id));
    stopIfCancelled();
    return summary;
  } catch (e) {
    if (scan.cancelled) throw new CardError('cancelled');
    if (e instanceof CardError) throw e;
    logError('metroCard.scan', e);
    throw new CardError('lost');
  } finally {
    // Not awaited: the library keeps the reader on for a second so a card still
    // held against the phone is not handed to another app.
    if (current === scan || current === null) {
      current = null;
      closing = release(nfc);
    }
  }
};
