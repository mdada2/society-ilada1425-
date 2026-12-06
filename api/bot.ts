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

async function handleBotUpdate(bot: TelegramBot, firestore: any, rawUpdate: any) {
  const update = typeof rawUpdate === 'string' ? JSON.parse(rawUpdate) : rawUpdate;
  const msg = update?.message || update?.edited_message;
  if (!msg || typeof msg.text !== 'string') return;

  const chatId = msg.chat.id;
  const text = msg.text.trim();
  if (!text) return;

  await bot.sendChatAction(chatId, 'typing').catch(() => {});

  try {
    const session = await getBotSession(firestore, chatId);
    const reply = await processSocietyBotMessage({
      chatId,
      text,
      firstName: msg.from?.first_name,
      session,
      saveSessionFn: (next) => saveBotSession(firestore, next),
      loadSnapshotFn: (forceRefresh) => loadSocietyBotSnapshot(firestore, forceRefresh),
    });

    try {
      await bot.sendMessage(chatId, reply.text, {
        parse_mode: reply.parseMode,
        reply_markup: reply.replyMarkup,
      });
    } catch {
      const plainText = reply.text.replace(/<[^>]+>/g, '');
      await bot.sendMessage(chatId, plainText, {
        reply_markup: reply.replyMarkup,
      });
    }
  } catch (err: any) {
    console.error('Telegram update processing error:', err?.code || err?.message || err);
    const errMsg =
      err?.code === 'permission-denied'
        ? '⚠️ Firebase Firestore Rules मुळे Bot डेटा वाचू शकत नाही. कृपया Rules तपासा.'
        : '⚠️ तात्पुरती तांत्रिक अडचण आली. कृपया पुन्हा प्रयत्न करा.';
    await bot.sendMessage(chatId, errMsg).catch(() => {});
  }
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
    let info = await bot.getWebHookInfo();
    if (req.query?.clear_error === '1' && info.url) {
      await bot.setWebHook(info.url);
      info = await bot.getWebHookInfo();
    }
    const lastErrorAtIst = info.last_error_date
      ? new Date(info.last_error_date * 1000).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
      : null;
    return res.status(200).json({
      status: 'running_sync_mode',
      vercel: IS_VERCEL,
      webhook: info.url || null,
      pending_update_count: info.pending_update_count || 0,
      last_error: info.last_error_message || null,
      last_error_at_ist: lastErrorAtIst,
    });
  } catch (err: any) {
    return res.status(200).json({
      status: 'init_failed',
      reason: err?.message || 'Missing bot token or init error',
    });
  }
}
