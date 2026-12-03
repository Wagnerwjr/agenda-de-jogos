import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Alert, Linking, Platform } from 'react-native';

import { api } from '@/api/client';
import { storage } from '@/lib/storage';

export const CHANNEL_ID = 'jogos';
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
const PUSH_TOKEN_KEY = 'push_token';

export type PushPermission = 'granted' | 'denied' | 'undetermined';

/** Como exibir notificações com o app aberto. */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** No Android 13+, o pedido de permissão só aparece depois que existe um canal. */
export async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Lembretes e resultados de jogos',
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
  });
}

export async function getPushPermission(): Promise<PushPermission> {
  if (Platform.OS === 'web') return 'denied';
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

function confirm(title: string, message: string, confirmLabel: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Agora não', style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/**
 * Explica o benefício ANTES de abrir o pedido do sistema (requisito 4.5).
 * Retorna true se a permissão foi concedida. A decisão do usuário é respeitada: sem insistência.
 */
export async function requestPushPermissionWithExplanation(): Promise<boolean> {
  const current = await getPushPermission();
  if (current === 'granted') return true;

  if (current === 'denied') {
    const open = await confirm(
      'Notificações bloqueadas',
      'As notificações deste app estão desativadas nas configurações do celular. Você pode ativá-las lá quando quiser.',
      'Abrir configurações',
    );
    if (open) Linking.openSettings();
    return false;
  }

  const proceed = await confirm(
    'Receber avisos dos jogos?',
    'Vamos avisar antes do início das partidas que você escolher e quando elas terminarem, com o placar. ' +
      'Em seguida, o celular vai pedir sua permissão.',
    'Continuar',
  );
  if (!proceed) return false;

  await ensureChannel();
  const result = await Notifications.requestPermissionsAsync();
  if (result.granted) await registerDevice();
  return result.granted;
}

/** Erro de configuração do push (ex.: falta projectId do EAS, Expo Go no Android). */
let lastRegistrationError: string | null = null;
export const getPushRegistrationError = () => lastRegistrationError;

/** Obtém o token push do aparelho e cadastra no backend. */
export async function registerDevice(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  if (isExpoGo && Platform.OS === 'android') {
    lastRegistrationError = 'Expo Go no Android não recebe push remoto. Use um build próprio (APK).';
    return null;
  }
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    lastRegistrationError = 'projectId do EAS não configurado (rode "npx eas-cli@latest init").';
    console.warn(lastRegistrationError);
    return null;
  }
  try {
    await ensureChannel();
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api('/v1/devices', {
      method: 'POST',
      body: { pushToken: token, platform: Platform.OS, permissionGranted: true },
    });
    await storage.set(PUSH_TOKEN_KEY, token);
    lastRegistrationError = null;
    return token;
  } catch (err) {
    // Comum no Expo Go (Android não suporta push remoto lá) ou sem internet.
    lastRegistrationError = (err as Error).message;
    console.warn('Falha ao registrar push:', lastRegistrationError);
    return null;
  }
}

/** Chamado ao abrir/voltar ao app: mantém o backend em dia com a permissão atual. */
export async function syncPushRegistration(): Promise<PushPermission> {
  const permission = await getPushPermission();
  if (permission === 'granted') {
    await registerDevice();
  } else {
    const token = await storage.get(PUSH_TOKEN_KEY);
    if (token) {
      await api('/v1/devices/permission', { method: 'POST', body: { pushToken: token, permissionGranted: false } }).catch(
        () => {},
      );
    }
  }
  return permission;
}
