import TelegramBot from 'node-telegram-bot-api';
import {
  BOT_COMMANDS,
  getBotFirestore,
  getBotSession,
  loadSocietyBotSnapshot,
  processSocietyBotMessage,
  saveBotSession,
} from './lib/societyBotCore.js';

let initializedBot: TelegramBot | null = null;
let firestoreDb: any = null;

const BOT_TOKEN = process.env.VITE_TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '';
const IS_VERCEL = !!process.env.VERCEL;

async function initBot() {
  if (initializedBot && firestoreDb) {
    return { bot: initializedBot, db: firestoreDb };
  }

  firestoreDb = getBotFirestore();

  if (!BOT_TOKEN) {
    throw new Error('TELEGRAM_BOT_TOKEN / VITE_TELEGRAM_BOT_TOKEN missing');
  }

  initializedBot = new TelegramBot(BOT_TOKEN, { polling: !IS_VERCEL });
  initializedBot.setMyCommands(BOT_COMMANDS).catch((e) => {
    console.warn('Telegram setMyCommands warning:', e?.message || e);
  });

  return { bot: initializedBot, db: firestoreDb };
}

async function handleBotUpdate(bot: TelegramBot, firestore: any, update: any) {
  const msg = update?.message;
  if (!msg || typeof msg.text !== 'string') return;

  const chatId = msg.chat.id;
  const text = msg.text.trim();
  if (!text) return;

  await bot.sendChatAction(chatId, 'typing').catch(() => {});

  const session = await getBotSession(firestore, chatId);
  const reply = await processSocietyBotMessage({
    chatId,
    text,
    firstName: msg.from?.first_name,
    session,
    saveSessionFn: (next) => saveBotSession(firestore, next),
    loadSnapshotFn: (forceRefresh) => loadSocietyBotSnapshot(firestore, forceRefresh),
  });

  await bot.sendMessage(chatId, reply.text, {
    parse_mode: reply.parseMode,
    reply_markup: reply.replyMarkup,
  });
}

export default async function handler(req: any, res: any) {
  if (req.method === 'POST') {
    try {
      const { bot, db } = await initBot();
      await handleBotUpdate(bot, db, req.body);
      return res.status(200).send('OK');
    } catch (error: any) {
      console.error('Telegram webhook error:', error?.message || error);
      return res.status(200).send('OK');
    }
  }

  // Diagnostics
  try {
    const { bot } = await initBot();
    const info = await bot.getWebHookInfo();
    return res.status(200).json({
      status: 'running_sync_mode',
      vercel: IS_VERCEL,
      webhook: info.url || null,
      pending_update_count: info.pending_update_count || 0,
      last_error: info.last_error_message || null,
    });
  } catch (err: any) {
    return res.status(200).json({
      status: 'init_failed',
      reason: err?.message || 'Missing bot token or init error',
    });
  }
}
