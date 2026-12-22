import React, { useState } from 'react';
import { Linking, Share, Text, View } from 'react-native';
import { ToolScreen, Group, ItemRow, FormSheet, DateField } from '../../components/tools/ToolKit';
import ContactRow from '../../components/tools/emergency/ContactRow';
import Button from '../../components/ui/Button';
import Chip from '../../components/ui/Chip';
import EmptyState from '../../components/ui/EmptyState';
import Input from '../../components/ui/Input';
import { useToast } from '../../components/ui/Toast';
import { useTool } from '../../lib/tools/useTool';
import { BLOOD_GROUPS, HELPLINES, KIND, cleanPhone, dialUrl, nextDonationDay, pickCard, shareText } from '../../lib/tools/emergency';
import { parseDay, toDay } from '../../lib/tools/countdown';
import { uuid } from '../../utils/uuid';
import { fmt } from '../../utils/date';
import { logError } from '../../lib/log';
import { COLORS, FONT, SPACING, themedStyles } from '../../constants/theme';

export default function EmergencyScreen() {
  const { items, add, update } = useTool(KIND);
  const { show } = useToast();
  const item = pickCard(items);
  const card = item?.data || {};
  const contacts = card.contacts || [];
  const [cardForm, setCardForm] = useState(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [contactForm, setContactForm] = useState(null);
  const [contactOpen, setContactOpen] = useState(false);

  const save = async (data) => {
    if (item) await update(item.id, { data });
    else await add({ title: 'Emergency card', data });
  };

  const call = async (phone) => {
    const url = dialUrl(phone);
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch (e) {
      logError('emergency.call', e);
      show('Could not open the phone app', { variant: 'error' });
    }
  };

  const share = async () => {
    try {
      await Share.share({ message: shareText(card) });
    } catch (e) {
      logError('emergency.share', e);
      show('Could not share the card', { variant: 'error' });
    }
  };

  const editCard = () => {
    setCardForm({
      name: card.name || '', bloodGroup: card.bloodGroup || '', conditions: card.conditions || '',
      address: card.address || '', lastDonation: parseDay(card.lastDonation),
    });
    setCardOpen(true);
  };
  const setC = (patch) => setCardForm((f) => ({ ...f, ...patch }));

  const saveCard = async () => {
    const data = {
      name: cardForm.name.trim(),
      bloodGroup: cardForm.bloodGroup,
      conditions: cardForm.conditions.trim(),
      address: cardForm.address.trim(),
      lastDonation: cardForm.lastDonation ? toDay(cardForm.lastDonation) : null,
    };
    if (!data.name) throw new Error('Enter your name');
    if (data.lastDonation && data.lastDonation > toDay(new Date())) throw new Error('Last donation cannot be in the future');
    await save(data);
  };

  const editContact = (contact) => {
    setContactForm(contact ? { ...contact } : { id: null, name: '', relation: '', phone: '' });
    setContactOpen(true);
  };
  const setP = (patch) => setContactForm((f) => ({ ...f, ...patch }));

  const saveContact = async () => {
    const next = {
      id: contactForm.id || uuid(),
      name: contactForm.name.trim(),
      relation: contactForm.relation.trim(),
      phone: contactForm.phone.trim(),
    };
    if (!next.name) throw new Error('Enter a name');
    if (cleanPhone(next.phone).length < 3) throw new Error('Enter a phone number');
    await save({ contacts: contactForm.id ? contacts.map((c) => (c.id === next.id ? next : c)) : [...contacts, next] });
  };

  const hasDetails = !!card.name;
  const nextDonation = nextDonationDay(card.lastDonation);
  const canDonate = nextDonation && nextDonation <= toDay(new Date());

  return (
    <ToolScreen title="Emergency card">
      {!hasDetails ? (
        <EmptyState
          icon="medkit-outline"
          title="No card yet"
          subtitle="Keep your blood group, conditions and family numbers in one place."
          action={<Button title="Set up my card" fullWidth={false} onPress={editCard} />}
        />
      ) : (
        <>
          <Group padded>
            <View style={styles.head}>
              <Text style={styles.name}>{card.name}</Text>
              {card.bloodGroup ? <Text style={styles.blood} accessibilityLabel={`Blood group ${card.bloodGroup}`}>{card.bloodGroup}</Text> : null}
            </View>
            {card.conditions ? <Field label="Allergies or conditions" value={card.conditions} /> : null}
            {card.address ? <Field label="Address" value={card.address} /> : null}
            {card.lastDonation ? (
              <Field
                label="Last blood donation"
                value={`${fmt(parseDay(card.lastDonation))}. ${canDonate ? 'You can likely donate again now.' : `Next: around ${fmt(parseDay(nextDonation))}.`}`}
              />
            ) : null}
            {card.lastDonation ? <Text style={styles.hint}>About 4 months between donations. The blood bank decides.</Text> : null}
          </Group>
          <View style={styles.actions}>
            <Button title="Share" size="md" onPress={share} style={{ flex: 1 }} fullWidth={false} />
            <Button title="Edit card" size="md" variant="outline" onPress={editCard} style={{ flex: 1 }} fullWidth={false} />
          </View>
        </>
      )}

      <Group title="Emergency contacts">
        {contacts.map((c) => (
          <ContactRow key={c.id} contact={c} onCall={() => call(c.phone)} onEdit={() => editContact(c)} />
        ))}
        <ItemRow icon="add-outline" title="Add contact" subtitle={contacts.length ? null : 'Family or a friend to call'} onPress={() => editContact(null)} />
      </Group>

      <Group title="National helplines">
        {HELPLINES.map((h) => (
          <ItemRow key={h.number} title={h.name} subtitle={h.note} value={h.number} valueColor={COLORS.primary} onPress={() => call(h.number)} />
        ))}
      </Group>

      <FormSheet visible={cardOpen} title="My card" onClose={() => setCardOpen(false)} onSubmit={saveCard}>
        {cardForm ? (
          <>
            <Input variant="surface" label="Name" value={cardForm.name} onChangeText={(name) => setC({ name })} autoCapitalize="words" maxLength={80} />
            <Text style={styles.formLabel}>Blood group</Text>
            <View style={styles.chips}>
              {BLOOD_GROUPS.map((g) => (
                <Chip key={g} label={g} selected={cardForm.bloodGroup === g} onPress={() => setC({ bloodGroup: cardForm.bloodGroup === g ? '' : g })} />
              ))}
            </View>
            <Input variant="surface" label="Allergies or conditions" value={cardForm.conditions} onChangeText={(conditions) => setC({ conditions })} placeholder="Diabetes, penicillin allergy" autoCapitalize="sentences" multiline maxLength={500} />
            <Input variant="surface" label="Address" value={cardForm.address} onChangeText={(address) => setC({ address })} autoCapitalize="words" multiline maxLength={300} />
            <DateField label="Last blood donation" value={cardForm.lastDonation} onChange={(lastDonation) => setC({ lastDonation })} clearable />
          </>
        ) : null}
      </FormSheet>

      <FormSheet
        visible={contactOpen}
        title={contactForm?.id ? 'Edit contact' : 'New contact'}
        onClose={() => setContactOpen(false)}
        onSubmit={saveContact}
        onDelete={contactForm?.id ? () => save({ contacts: contacts.filter((c) => c.id !== contactForm.id) }) : undefined}
      >
        {contactForm ? (
          <>
            <Input variant="surface" label="Name" value={contactForm.name} onChangeText={(name) => setP({ name })} autoCapitalize="words" maxLength={80} />
            <Input variant="surface" label="Relation" value={contactForm.relation} onChangeText={(relation) => setP({ relation })} placeholder="Abba, wife, friend" autoCapitalize="words" maxLength={40} />
            <Input variant="surface" label="Phone" value={contactForm.phone} onChangeText={(phone) => setP({ phone })} keyboardType="phone-pad" maxLength={20} />
          </>
        ) : null}
      </FormSheet>
    </ToolScreen>
  );
}

const Field = ({ label, value }) => (
  <View style={{ marginTop: SPACING.md }}>
    <Text style={styles.fieldLabel}>{label}</Text>
    <Text style={styles.fieldValue}>{value}</Text>
  </View>
);

const styles = themedStyles(() => ({
  head: { flexDirection: 'row', alignItems: 'center' },
  name: { flex: 1, color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 20 },
  blood: { color: COLORS.primary, fontFamily: FONT.bold, fontSize: 28, marginLeft: SPACING.md },
  fieldLabel: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12 },
  fieldValue: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15, marginTop: 2 },
  hint: { color: COLORS.textMuted, fontFamily: FONT.regular, fontSize: 12, marginTop: SPACING.xs },
  actions: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.lg },
  formLabel: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13, marginBottom: SPACING.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginBottom: SPACING.lg },
}));
