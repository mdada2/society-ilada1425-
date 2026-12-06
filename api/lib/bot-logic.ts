import TelegramBot from 'node-telegram-bot-api';
import * as dotenv from 'dotenv';
import {
  BOT_COMMANDS,
  getBotFirestore,
  getBotSession,
  loadSocietyBotSnapshot,
  processSocietyBotMessage,
  saveBotSession,
} from './societyBotCore.js';

dotenv.config();

const BOT_TOKEN = process.env.VITE_TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '';
const IS_VERCEL = process.env.VERCEL === '1';

let initializedBot: TelegramBot | null = null;
let firestoreDb: any = null;

export async function initBot() {
  if (initializedBot && firestoreDb) {
    return { bot: initializedBot, db: firestoreDb };
  }

  firestoreDb = getBotFirestore();

  if (!BOT_TOKEN) {
    throw new Error('TELEGRAM_BOT_TOKEN / VITE_TELEGRAM_BOT_TOKEN is missing');
  }

  initializedBot = new TelegramBot(BOT_TOKEN, { polling: !IS_VERCEL });
  initializedBot.setMyCommands(BOT_COMMANDS).catch((e) => {
    console.warn('Telegram setMyCommands warning:', e?.message || e);
  });

  initializedBot.on('message', async (msg) => {
    const chatId = msg.chat.id;
    const text = (msg.text || '').trim();
    if (!text) return;

    try {
      await initializedBot?.sendChatAction(chatId, 'typing').catch(() => {});
      const session = await getBotSession(firestoreDb, chatId);
      const reply = await processSocietyBotMessage({
        chatId,
        text,
        firstName: msg.from?.first_name,
        session,
        saveSessionFn: (next) => saveBotSession(firestoreDb, next),
        loadSnapshotFn: (forceRefresh) => loadSocietyBotSnapshot(firestoreDb, forceRefresh),
      });

      await initializedBot?.sendMessage(chatId, reply.text, {
        parse_mode: reply.parseMode,
        reply_markup: reply.replyMarkup,
      });
    } catch (err) {
      console.error('Local bot message handling error:', err);
      await initializedBot
        ?.sendMessage(chatId, '❌ तांत्रिक अडचण आली. कृपया पुन्हा प्रयत्न करा.')
        .catch(() => {});
    }
  });

  initializedBot.on('polling_error', (error) => {
    console.error('Polling error:', error);
  });

  return { bot: initializedBot, db: firestoreDb };
}

if (
  !process.env.VERCEL &&
  process.argv[1] &&
  (import.meta.url.includes(process.argv[1]) || process.argv[1].endsWith('bot-logic.ts'))
) {
  console.log('🏠 Local Telegram Bot starting...');
  initBot().catch((err) => {
    console.error('❌ Failed to start local bot:', err);
  });
}
