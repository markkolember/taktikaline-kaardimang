import nodemailer from 'nodemailer';

/**
 * E-kirjade saatmine (konto kinnitamine, unustatud parool, häired). Seadistus keskkonnamuutujatega:
 *   SMTP_URL   näiteks smtps://kasutaja:rakenduse-parool@smtp.gmail.com:465
 *   MAIL_FROM  saatja, näiteks "Kaardimäng <kasutaja@gmail.com>"
 * Kui SMTP_URL puudub, e-kirju ei saadeta ja e-posti funktsioonid on välja lülitatud.
 */
export interface Mailer {
  enabled: boolean;
  send(to: string, subject: string, text: string): Promise<boolean>;
}

export function createMailer(url = process.env.SMTP_URL, from = process.env.MAIL_FROM): Mailer {
  if (!url) return { enabled: false, send: async () => false };
  const transport = nodemailer.createTransport(url);
  return {
    enabled: true,
    async send(to, subject, text) {
      try {
        await transport.sendMail({ from: from || undefined, to, subject, text, disableFileAccess: true, disableUrlAccess: true } as any);
        return true;
      } catch (e) {
        console.error('E-kirja saatmine ebaõnnestus:', (e as Error).message);
        return false;
      }
    },
  };
}
