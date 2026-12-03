import { Expo, type ExpoPushMessage, type ExpoPushTicket } from 'expo-server-sdk';

/** Abstração do envio, para poder testar sem chamar o serviço real. */
export interface PushSender {
  send(messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]>;
}

/**
 * Envia pelo Expo Push Service, que entrega via FCM (Android) e APNs (iOS).
 * Assim o backend não muda quando o app for publicado também no iOS.
 */
export class ExpoPushSender implements PushSender {
  private readonly expo: Expo;

  constructor(accessToken?: string) {
    this.expo = new Expo({ accessToken });
  }

  async send(messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]> {
    const tickets: ExpoPushTicket[] = [];
    for (const chunk of this.expo.chunkPushNotifications(messages)) {
      try {
        tickets.push(...(await this.expo.sendPushNotificationsAsync(chunk)));
      } catch (err) {
        // Falha do lote inteiro (rede, credenciais): marca cada mensagem como erro.
        for (let i = 0; i < chunk.length; i++) {
          tickets.push({ status: 'error', message: (err as Error).message });
        }
      }
    }
    return tickets;
  }
}

export const isValidPushToken = (token: string) => Expo.isExpoPushToken(token);
