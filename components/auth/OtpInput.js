import React, { useRef } from 'react';
import { View, TextInput } from 'react-native';
import { COLORS, FONT, SPACING, themedStyles } from '../../constants/theme';
import { OTP_LENGTH, sanitizeCode } from '../../lib/emailAuth';

// Six single-digit boxes. Typing auto-advances, backspace on an empty box
// steps back, and pasting (or SMS/email autofill) of a full code fills all.
export default function OtpInput({ value, onChange, onComplete, editable = true, hasError = false }) {
  const refs = useRef([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => value[i] || '');

  const focusAt = (i) => refs.current[Math.max(0, Math.min(OTP_LENGTH - 1, i))]?.focus();

  const commit = (next) => {
    onChange(next);
    if (next.length === OTP_LENGTH) onComplete?.(next);
  };

  const handleChange = (i, text) => {
    const clean = sanitizeCode(text);
    if (clean.length === 0) {
      // Deleted this box's digit.
      commit(value.slice(0, i) + value.slice(i + 1));
      return;
    }
    if (clean.length > 1) {
      // Paste / autofill: fill from the start with the whole code.
      const next = sanitizeCode(value.slice(0, i) + clean);
      commit(next);
      focusAt(next.length >= OTP_LENGTH ? OTP_LENGTH - 1 : next.length);
      return;
    }
    const next = sanitizeCode(value.slice(0, i) + clean + value.slice(i + 1));
    commit(next);
    if (i < OTP_LENGTH - 1) focusAt(i + 1);
  };

  const handleKeyPress = (i, e) => {
    if (e.nativeEvent.key === 'Backspace' && !digits[i] && i > 0) {
      commit(value.slice(0, i - 1) + value.slice(i));
      focusAt(i - 1);
    }
  };

  return (
    <View style={styles.row} accessible={false}>
      {digits.map((d, i) => (
        <TextInput
          key={i}
          ref={(r) => { refs.current[i] = r; }}
          value={d}
          onChangeText={(t) => handleChange(i, t)}
          onKeyPress={(e) => handleKeyPress(i, e)}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={i === 0 ? OTP_LENGTH : 2}
          textContentType="oneTimeCode"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          importantForAutofill={i === 0 ? 'yes' : 'no'}
          autoFocus={i === 0}
          editable={editable}
          selectTextOnFocus
          selectionColor={COLORS.primary}
          accessibilityLabel={`Digit ${i + 1} of ${OTP_LENGTH}`}
          style={[styles.box, d ? styles.boxFilled : null, hasError ? styles.boxError : null]}
        />
      ))}
    </View>
  );
}

const styles = themedStyles(() => ({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.sm, width: '100%' },
  box: {
    flex: 1,
    height: 56,
    maxWidth: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
    fontFamily: FONT.semibold,
    fontSize: 22,
    textAlign: 'center',
  },
  boxFilled: { borderColor: COLORS.primary },
  boxError: { borderColor: COLORS.danger },
}));
