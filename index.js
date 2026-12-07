// Bot de AFK para UM canal de voz só.
// Fica dentro do canal vigiado (Bate-papo), percebe quem fala e quem está com o
// som desativado, e move pro canal AFK quem passar do limite. Os outros canais
// de voz do servidor não são tocados.

import { Client, Events, GatewayIntentBits, PermissionFlagsBits } from 'discord.js';
import { entersState, joinVoiceChannel, VoiceConnectionStatus } from '@discordjs/voice';
import { InactivityTracker } from './tracker.js';

// ---------- configuração (.env) ----------

function required(name) {
  const v = process.env[name]?.trim();
  if (!v) {
    console.error(`Faltou a variável ${name} no .env (veja o .env.example).`);
    process.exit(1);
  }
  return v;
}

function positiveNumber(name, fallback) {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) {
    console.error(`${name} precisa ser um número maior que zero (veio "${raw}").`);
    process.exit(1);
  }
  return n;
}

const cfg = {
  token: required('DISCORD_TOKEN'),
  guildId: required('GUILD_ID'),
  watchId: required('WATCH_CHANNEL_ID'),
  afkId: required('AFK_CHANNEL_ID'),
  limitMin: positiveNumber('AFK_MINUTES', 10),
  checkSec: positiveNumber('CHECK_INTERVAL_SECONDS', 15),
  ignoreStreaming: process.env.IGNORE_STREAMING?.trim().toLowerCase() === 'true',
};

if (cfg.watchId === cfg.afkId) {
  console.error('WATCH_CHANNEL_ID e AFK_CHANNEL_ID não podem ser o mesmo canal.');
  process.exit(1);
}

const log = (...args) =>
  console.log(new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }), '|', ...args);

// ---------- estado ----------

const tracker = new InactivityTracker(cfg.limitMin * 60_000);
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

let connection = null;
let listening = false; // só acusa AFK enquanto está conectado e ouvindo
let reconnectTimer = null;
let shuttingDown = false;
let checking = false;

// ---------- conexão de voz ----------

function scheduleReconnect(delayMs = 5_000) {
  if (shuttingDown || reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect().catch((err) => {
      log('Falha ao reconectar no canal vigiado:', err.message);
      scheduleReconnect(30_000);
    });
  }, delayMs);
}

function destroyConnection() {
  if (connection && connection.state.status !== VoiceConnectionStatus.Destroyed) {
    connection.destroy();
  }
}

async function connect() {
  const guild = await client.guilds.fetch(cfg.guildId);
  const channel = await guild.channels.fetch(cfg.watchId);
  if (!channel?.isVoiceBased()) throw new Error('WATCH_CHANNEL_ID não é um canal de voz.');

  const conn = joinVoiceChannel({
    guildId: guild.id,
    channelId: channel.id,
    adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: false, // precisa ouvir para saber quem está falando
    selfMute: true, // nunca fala nada
  });
  connection = conn;

  conn.on('stateChange', (_old, next) => {
    const wasListening = listening;
    listening = next.status === VoiceConnectionStatus.Ready;
    if (listening && !wasListening) {
      // Enquanto esteve fora não ouviu ninguém: todo mundo ganha um relógio novo.
      tracker.resetSpeaking(Date.now());
      log(`Ouvindo o canal "${channel.name}". Limite: ${cfg.limitMin} min.`);
    }
  });

  conn.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      // Queda rápida de rede: dá alguns segundos para a própria lib se recuperar.
      await Promise.race([
        entersState(conn, VoiceConnectionStatus.Signalling, 5_000),
        entersState(conn, VoiceConnectionStatus.Connecting, 5_000),
      ]);
    } catch {
      destroyConnection();
    }
  });

  conn.on(VoiceConnectionStatus.Destroyed, () => {
    if (connection === conn) listening = false;
    if (!shuttingDown) {
      log('Conexão de voz encerrada; tentando voltar ao canal vigiado...');
      scheduleReconnect();
    }
  });

  conn.on('error', (err) => log('Erro na conexão de voz:', err.message));

  // Se o áudio (UDP) não conectar em 30 s, desiste dessa tentativa e tenta de novo.
  entersState(conn, VoiceConnectionStatus.Ready, 30_000).catch(() => {
    if (connection === conn && !listening && !shuttingDown) {
      log('Não consegui conectar no áudio do canal em 30 s (rede UDP). Tentando de novo...');
      destroyConnection();
    }
  });

  // Qualquer pacote de áudio recebido de alguém = essa pessoa está falando.
  conn.receiver.speaking.on('start', (id) => tracker.touch(id, Date.now()));
  conn.receiver.speaking.on('end', (id) => tracker.touch(id, Date.now()));
}

// ---------- quem está no canal ----------

async function humansInWatchChannel(guild) {
  const out = [];
  for (const state of guild.voiceStates.cache.values()) {
    if (state.channelId !== cfg.watchId) continue;
    const member = state.member ?? (await guild.members.fetch(state.id).catch(() => null));
    if (!member || member.user.bot) continue;
    out.push({ member, state });
  }
  return out;
}

// ---------- verificação periódica ----------

async function check() {
  if (!listening || checking) return;
  checking = true;
  try {
    const guild = client.guilds.cache.get(cfg.guildId);
    if (!guild) return;
    const now = Date.now();
    const people = await humansInWatchChannel(guild);

    tracker.sync(
      people.map(({ state }) => ({ id: state.id, deaf: Boolean(state.deaf) })),
      now,
    );

    // Quem está falando neste exato momento conta como ativo.
    for (const id of connection.receiver.speaking.users.keys()) tracker.touch(id, now);

    if (cfg.ignoreStreaming) {
      for (const { state } of people) {
        if (state.streaming || state.selfVideo) tracker.touch(state.id, now);
      }
    }

    const byId = new Map(people.map((p) => [p.state.id, p]));
    for (const { id, reason } of tracker.due(now)) {
      const p = byId.get(id);
      if (!p) continue;
      // Confere de novo, logo antes de mover, que a pessoa ainda está no Bate-papo.
      if (p.member.voice.channelId !== cfg.watchId) {
        tracker.leave(id);
        continue;
      }
      try {
        await p.member.voice.setChannel(cfg.afkId, `AFK: ${reason} há ${cfg.limitMin}+ min`);
        tracker.leave(id);
        log(`Movido para o AFK: ${p.member.user.tag} (${reason}).`);
      } catch (err) {
        // Sem permissão, canal cheio etc. Tenta de novo só depois de outro ciclo completo.
        tracker.touch(id, now);
        log(`Não consegui mover ${p.member.user.tag}:`, err.message);
      }
    }
  } catch (err) {
    log('Erro na verificação:', err.message);
  } finally {
    checking = false;
  }
}

// ---------- eventos do Discord ----------

client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  // O próprio bot foi tirado do Bate-papo (movido ou desconectado): volta.
  if (newState.id === client.user?.id) {
    if (newState.channelId !== cfg.watchId && !shuttingDown) destroyConnection();
    return;
  }
  if (newState.member?.user.bot) return;

  const now = Date.now();
  const wasIn = oldState.channelId === cfg.watchId;
  const isIn = newState.channelId === cfg.watchId;
  if (isIn && !wasIn) tracker.join(newState.id, Boolean(newState.deaf), now);
  else if (wasIn && !isIn) tracker.leave(newState.id);
  else if (isIn) tracker.setDeaf(newState.id, Boolean(newState.deaf), now);
});

function warnMissingPermissions(guild) {
  const me = guild.members.me;
  const watch = guild.channels.cache.get(cfg.watchId);
  const afk = guild.channels.cache.get(cfg.afkId);
  if (!afk?.isVoiceBased()) log('ATENÇÃO: AFK_CHANNEL_ID não é um canal de voz deste servidor.');
  const need = [
    [watch, PermissionFlagsBits.ViewChannel, 'Ver canal (Bate-papo)'],
    [watch, PermissionFlagsBits.Connect, 'Conectar (Bate-papo)'],
    [watch, PermissionFlagsBits.MoveMembers, 'Mover membros (Bate-papo)'],
    [afk, PermissionFlagsBits.ViewChannel, 'Ver canal (AFK)'],
    [afk, PermissionFlagsBits.Connect, 'Conectar (AFK)'],
  ];
  for (const [ch, perm, label] of need) {
    if (ch && me && !ch.permissionsFor(me)?.has(perm)) log(`ATENÇÃO: falta a permissão "${label}" para o bot.`);
  }
}

client.once(Events.ClientReady, async (c) => {
  log(`Logado como ${c.user.tag}.`);
  try {
    const guild = await c.guilds.fetch(cfg.guildId);
    await guild.channels.fetch();
    await guild.members.fetchMe();
    warnMissingPermissions(guild);
    await connect();
  } catch (err) {
    log('Não consegui entrar no canal vigiado:', err.message);
    scheduleReconnect(30_000);
  }
  setInterval(check, cfg.checkSec * 1_000);
});

client.on(Events.Error, (err) => log('Erro do cliente Discord:', err.message));
process.on('unhandledRejection', (err) => log('Erro não tratado:', err?.message ?? err));

function shutdown() {
  shuttingDown = true;
  log('Encerrando...');
  destroyConnection();
  client.destroy().finally(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

client.login(cfg.token);
