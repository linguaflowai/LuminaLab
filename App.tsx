import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';

import { APP_INFO } from './src/config/appInfo';
import { BACKGROUND_DARK, TEXT_PRIMARY, TEXT_SECONDARY } from './src/theme/colors';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function App(): React.JSX.Element {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <Text style={styles.title}>{APP_INFO.name}</Text>
      <Text style={styles.subtitle}>{APP_INFO.family}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKGROUND_DARK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: TEXT_PRIMARY,
    fontSize: 32,
    fontWeight: '700',
  },
  subtitle: {
    color: TEXT_SECONDARY,
    fontSize: 14,
    marginTop: 8,
  },
});
