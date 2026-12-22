import React, { useEffect, useState } from 'react';
import { View, Text, Image, Pressable } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import Input from '../../ui/Input';
import Chip from '../../ui/Chip';
import Button from '../../ui/Button';
import { FormSheet, DateField } from '../ToolKit';
import { useToast } from '../../ui/Toast';
import PhotoViewer from './PhotoViewer';
import { askForReminders } from '../documents/askForReminders';
import { photoUri, photoExists, savePhoto, deletePhoto, discardPicked } from './photoStore';
import { COLORS, FONT, RADIUS, SPACING, TEXT_STYLES, themedStyles } from '../../../constants/theme';
import { dayKey, parseDay, noonISO } from '../../../lib/tools/documents';
import { warrantyExpiry, parseMonths, parsePrice } from '../../../lib/tools/warranty';
import { toInputText } from '../../../lib/money';
import { fmt } from '../../../utils/date';
import { logError } from '../../../lib/log';

const QUICK_MONTHS = [6, 12, 24, 36];

const WarrantyForm = ({ visible, item, onClose, add, update, remove }) => {
  const { show } = useToast();
  const [product, setProduct] = useState('');
  const [shop, setShop] = useState('');
  const [price, setPrice] = useState('');
  const [purchase, setPurchase] = useState(dayKey(new Date()));
  const [months, setMonths] = useState('12');
  const [picked, setPicked] = useState(null); // a new photo, not yet copied in
  const [dropped, setDropped] = useState(false); // the saved photo is to be removed
  const [missing, setMissing] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [pickError, setPickError] = useState('');

  const saved = item?.data?.photo || null;

  useEffect(() => {
    if (!visible) return undefined;
    const d = item?.data || {};
    setProduct(item?.title || '');
    setShop(d.shop || '');
    setPrice(d.price_minor != null ? toInputText(d.price_minor) : '');
    setPurchase(d.purchase || dayKey(new Date()));
    setMonths(d.months ? String(d.months) : '12');
    setPicked(null);
    setDropped(false);
    setMissing(false);
    setViewing(false);
    setPickError('');
    let alive = true;
    if (d.photo) photoExists(d.photo).then((ok) => { if (alive) setMissing(!ok); });
    return () => { alive = false; };
  }, [visible, item?.id]);

  const hasSaved = !!saved && !dropped;
  const preview = picked ? picked.uri : hasSaved && !missing ? photoUri(saved) : null;
  const expiry = warrantyExpiry(purchase, parseMonths(months));

  const pick = async () => {
    setPickError('');
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true, multiple: false, base64: false });
      if (!res.canceled && res.assets?.[0]) setPicked(res.assets[0]);
    } catch (e) {
      logError('warranty.pick', e);
      setPickError('Could not open the photo');
    }
  };

  const removePhoto = () => {
    if (picked) setPicked(null);
    else setDropped(true);
  };

  const save = async () => {
    const name = product.trim();
    if (!name) throw new Error('Enter the product name');
    const n = parseMonths(months);
    if (!n) throw new Error('Enter the warranty length in months');
    const priceMinor = parsePrice(price);
    if (priceMinor === undefined) throw new Error('Enter a valid price, or leave it empty');
    const end = warrantyExpiry(purchase, n);
    if (!end) throw new Error('Pick the purchase date');
    if (parseDay(end) > new Date()) await askForReminders(show);

    let copied = null;
    if (picked) {
      try {
        copied = await savePhoto(picked.uri, picked.name);
      } catch (e) {
        logError('warranty.savePhoto', e);
        throw new Error('Could not save the photo');
      }
    }
    const data = { shop: shop.trim(), price_minor: priceMinor, purchase, months: n, expiry: end };
    // Leave the photo name alone unless it changed: the file may be on another phone.
    if (copied) data.photo = copied;
    else if (dropped) data.photo = null;
    const fields = { title: name, data, due_date: noonISO(end) };
    try {
      if (item) await update(item.id, fields);
      else await add(fields);
    } catch (e) {
      await deletePhoto(copied);
      throw e;
    }
    if (saved && (copied || dropped)) await deletePhoto(saved);
    await discardPicked(picked?.uri);
  };

  const onDelete = async () => {
    await remove(item.id);
    await deletePhoto(saved);
  };

  return (
    <FormSheet
      visible={visible}
      title={item ? 'Edit warranty' : 'New warranty'}
      onClose={onClose}
      onSubmit={save}
      onDelete={item ? onDelete : undefined}
    >
      <Input label="Product" value={product} onChangeText={setProduct} placeholder="Walton fridge" maxLength={60} autoCapitalize="sentences" variant="surface" />
      <Input label="Shop (optional)" value={shop} onChangeText={setShop} maxLength={60} autoCapitalize="words" variant="surface" />
      <Input label="Price (optional)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" maxLength={12} variant="surface" />
      <DateField label="Purchase date" value={parseDay(purchase)} onChange={(d) => d && setPurchase(dayKey(d))} />
      <Input label="Warranty in months" value={months} onChangeText={(t) => setMonths(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={3} variant="surface" style={{ marginBottom: SPACING.sm }} />
      <View style={styles.chips}>
        {QUICK_MONTHS.map((m) => (
          <Chip key={m} label={`${m} months`} selected={months === String(m)} onPress={() => setMonths(String(m))} />
        ))}
      </View>
      <Text style={styles.until}>
        {expiry ? `Warranty until ${fmt(parseDay(expiry))}. Reminders 30 and 7 days before.` : 'Enter the months to see the end date.'}
      </Text>

      <Text style={[TEXT_STYLES.label, { marginBottom: SPACING.sm }]}>Receipt photo (optional)</Text>
      {preview ? (
        <Pressable accessibilityRole="button" accessibilityLabel="View receipt full screen" onPress={() => setViewing(true)}>
          <Image source={{ uri: preview }} style={styles.thumb} resizeMode="cover" resizeMethod="resize" />
        </Pressable>
      ) : null}
      {hasSaved && missing && !picked ? (
        <Text style={styles.note}>The photo was added on another phone, or is no longer on this one. Photos do not sync.</Text>
      ) : null}
      <View style={styles.photoActions}>
        <Button title={preview ? 'Change photo' : 'Add photo'} variant="subtle" size="md" onPress={pick} style={{ flex: 1 }} />
        {picked || hasSaved ? (
          <Button title="Remove" variant="danger" size="md" onPress={removePhoto} style={{ flex: 1, marginLeft: SPACING.sm }} />
        ) : null}
      </View>
      {pickError ? <Text style={[styles.note, { color: COLORS.danger }]}>{pickError}</Text> : null}
      <Text style={TEXT_STYLES.caption}>Photos do not sync with your MoneyMate account. Your phone&apos;s own backup may include them.</Text>
      <PhotoViewer uri={viewing ? preview : null} onClose={() => setViewing(false)} />
    </FormSheet>
  );
};

const styles = themedStyles(() => ({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginBottom: SPACING.sm },
  until: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13, marginBottom: SPACING.lg },
  thumb: { width: '100%', height: 180, borderRadius: RADIUS.lg, backgroundColor: COLORS.surface, marginBottom: SPACING.sm },
  note: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13, lineHeight: 18, marginBottom: SPACING.sm },
  photoActions: { flexDirection: 'row', marginBottom: SPACING.sm },
}));

export default WarrantyForm;
