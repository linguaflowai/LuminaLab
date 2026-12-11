import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { getSecret, maskSecret, setSecret, deleteSecret, type SecretName } from '../services/secureStorage';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { AppTextInput } from './AppTextInput';

interface SecretFieldProps {
  name: SecretName;
  label: string;
  placeholder?: string;
  /** Liefert true, wenn der Wert formal gueltig ist. */
  validate?: (value: string) => boolean;
  secure?: boolean;
}

type Feedback = { kind: 'success' | 'error'; text: string } | null;

/** Eingabefeld fuer ein Geheimnis; gespeichert wird ausschliesslich ueber expo-secure-store. */
export function SecretField({ name, label, placeholder, validate, secure = false }: SecretFieldProps): ReactElement {
  const { t } = useTranslation();
  const [saved, setSaved] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(null);

  const load = useCallback(async (): Promise<void> => {
    try {
      setSaved(await getSecret(name));
    } catch {
      setFeedback({ kind: 'error', text: t('google.storageError') });
    }
  }, [name, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (): Promise<void> => {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return;
    }
    if (validate !== undefined && !validate(trimmed)) {
      setFeedback({ kind: 'error', text: t('google.invalidValue') });
      return;
    }
    try {
      await setSecret(name, trimmed);
      setValue('');
      setFeedback({ kind: 'success', text: t('google.saved') });
      await load();
    } catch {
      setFeedback({ kind: 'error', text: t('google.storageError') });
    }
  };

  const handleRemove = async (): Promise<void> => {
    try {
      await deleteSecret(name);
      setFeedback({ kind: 'success', text: t('google.removed') });
      await load();
    } catch {
      setFeedback({ kind: 'error', text: t('google.storageError') });
    }
  };

  return (
    <View style={styles.container}>
      <AppText variant="heading">{label}</AppText>
      <AppText variant="mono" tone="textSecondary">
        {saved !== null ? maskSecret(saved) : t('google.notSet')}
      </AppText>
      <AppTextInput
        value={value}
        onChangeText={setValue}
        placeholder={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry={secure}
        accessibilityLabel={label}
      />
      <AppButton label={t('google.save')} onPress={() => void handleSave()} disabled={value.trim().length === 0} />
      {saved !== null ? (
        <AppButton label={t('google.remove')} variant="secondary" onPress={() => void handleRemove()} />
      ) : null}
      {feedback !== null ? (
        <AppText accessibilityLiveRegion="polite" tone={feedback.kind === 'success' ? 'success' : 'danger'}>
          {feedback.text}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
});
