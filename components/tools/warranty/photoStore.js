import * as FileSystem from 'expo-file-system/legacy';
import { uuid } from '../../../utils/uuid';
import { logError } from '../../../lib/log';

// Receipt photos live only in the app's own folder on this phone. A record
// stores just the file name, so after sync another phone may have the name but
// not the file.

const folder = () => `${FileSystem.documentDirectory}warranty/`;
const SAFE_NAME = /^[A-Za-z0-9-]+\.[a-z0-9]{2,5}$/; // never a path

export const photoUri = (name) => (name && SAFE_NAME.test(name) ? `${folder()}${name}` : null);

export const photoExists = async (name) => {
  const uri = photoUri(name);
  if (!uri) return false;
  try {
    return !!(await FileSystem.getInfoAsync(uri)).exists;
  } catch (e) {
    logError('warranty.photoExists', e);
    return false;
  }
};

const extensionOf = (fileName) => {
  const ext = String(fileName || '').split('.').pop().toLowerCase();
  return ['jpg', 'jpeg', 'png', 'webp', 'heic', 'gif', 'bmp'].includes(ext) ? ext : 'jpg';
};

// Copy a picked image in; returns the file name to store.
export const savePhoto = async (sourceUri, fileName) => {
  const name = `${uuid()}.${extensionOf(fileName)}`;
  await FileSystem.makeDirectoryAsync(folder(), { intermediates: true });
  await FileSystem.copyAsync({ from: sourceUri, to: `${folder()}${name}` });
  return name;
};

// Never throws: a leftover file must not block saving or deleting a record.
export const deletePhoto = async (name) => {
  const uri = photoUri(name);
  if (!uri) return;
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch (e) {
    logError('warranty.deletePhoto', e);
  }
};

// Remove the picker's temporary copy once the photo is saved.
export const discardPicked = async (uri) => {
  if (!uri || !FileSystem.cacheDirectory || !uri.startsWith(FileSystem.cacheDirectory)) return;
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch (e) {
    logError('warranty.discardPicked', e);
  }
};

// For "delete all data": removes every receipt photo on this phone.
export const deleteAllPhotos = async () => {
  try {
    await FileSystem.deleteAsync(folder(), { idempotent: true });
  } catch (e) {
    logError('warranty.deleteAllPhotos', e);
  }
};
