// Bot de AFK para UM canal de voz só.
// Não entra na call: só acompanha o estado de voz de quem está no canal vigiado
// (Bate-papo) e move pro canal AFK quem ficar com o som desativado além do
// limite. Os outros canais de voz do servidor não são tocados.

import { Client, Events, GatewayIntentBits, PermissionFlagsBits } from 'discord.js';
import { DeafTracker } from './tracker.js';

// ---------- configuração (variáveis de ambiente / .env) ----------

function required(name) {
  const v = process.env[name]?.trim();
  if (!v) {
    console.error(`Faltou a variável ${name} (veja o .env.example).`);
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
};

if (cfg.watchId === cfg.afkId) {
  console.error('WATCH_CHANNEL_ID e AFK_CHANNEL_ID não podem ser o mesmo canal.');
  process.exit(1);
}

const log = (...args) =>
  console.log(new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }), '|', ...args);

// "Som desativado" = a própria pessoa desligou o áudio (fone riscado).
const isDeaf = (state) => Boolean(state?.selfDeaf);

// ---------- estado ----------

const tracker = new DeafTracker(cfg.limitMin * 60_000);
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

let ready = false;
let checking = false;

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
  if (!ready || checking) return;
  checking = true;
  try {
    const guild = client.guilds.cache.get(cfg.guildId);
    if (!guild) return;
    const now = Date.now();
    const people = await humansInWatchChannel(guild);
    tracker.sync(
      people.map(({ state }) => ({ id: state.id, deaf: isDeaf(state) })),
      now,
    );

    const byId = new Map(people.map((p) => [p.state.id, p]));
    for (const id of tracker.due(now)) {
      const p = byId.get(id);
      if (!p) continue;
      // Confere de novo, logo antes de mover, que a pessoa ainda está no
      // Bate-papo e continua com o som desativado.
      const voice = p.member.voice;
      if (voice.channelId !== cfg.watchId) {
        tracker.leave(id);
        continue;
      }
      if (!isDeaf(voice)) {
        tracker.update(id, false, now);
        continue;
      }
      try {
        await voice.setChannel(cfg.afkId, `AFK: som desativado há ${cfg.limitMin}+ min`);
        tracker.leave(id);
        log(`Movido para o AFK: ${p.member.user.tag} (som desativado há ${cfg.limitMin}+ min).`);
      } catch (err) {
        // Sem permissão, canal cheio etc. Tenta de novo só depois de outro ciclo completo.
        tracker.leave(id);
        tracker.update(id, true, now);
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
  if (newState.member?.user.bot) return;
  const now = Date.now();
  const wasIn = oldState.channelId === cfg.watchId;
  const isIn = newState.channelId === cfg.watchId;
  if (isIn) tracker.update(newState.id, isDeaf(newState), now);
  else if (wasIn) tracker.leave(newState.id);
});

function warnMissingPermissions(guild) {
  const me = guild.members.me;
  const watch = guild.channels.cache.get(cfg.watchId);
  const afk = guild.channels.cache.get(cfg.afkId);
  if (!watch?.isVoiceBased()) log('ATENÇÃO: WATCH_CHANNEL_ID não é um canal de voz deste servidor.');
  if (!afk?.isVoiceBased()) log('ATENÇÃO: AFK_CHANNEL_ID não é um canal de voz deste servidor.');
  const need = [
    [watch, PermissionFlagsBits.ViewChannel, 'Ver canal (Bate-papo)'],
    [watch, PermissionFlagsBits.MoveMembers, 'Mover membros (Bate-papo)'],
    [afk, PermissionFlagsBits.ViewChannel, 'Ver canal (AFK)'],
    [afk, PermissionFlagsBits.Connect, 'Conectar (AFK)'],
  ];
  let ok = true;
  for (const [ch, perm, label] of need) {
    if (ch && me && !ch.permissionsFor(me)?.has(perm)) {
      ok = false;
      log(`ATENÇÃO: falta a permissão "${label}" para o bot.`);
    }
  }
  return ok;
}

client.once(Events.ClientReady, async (c) => {
  log(`Logado como ${c.user.tag}.`);
  try {
    const guild = await c.guilds.fetch(cfg.guildId);
    await guild.channels.fetch();
    await guild.members.fetchMe();
    if (warnMissingPermissions(guild)) log('Permissões OK.');
    // O bot nunca fica em call. Se sobrou uma conexão antiga, sai dela.
    if (guild.members.me?.voice.channelId) {
      await guild.members.me.voice
        .disconnect('Bot de AFK não fica em call')
        .then(() => log('Saí de uma call que tinha ficado aberta.'))
        .catch((err) => log('Não consegui sair da call antiga:', err.message));
    }
    // Quem já estava ensurdecido quando o bot ligou começa a contar a partir de agora.
    const people = await humansInWatchChannel(guild);
    tracker.sync(people.map(({ state }) => ({ id: state.id, deaf: isDeaf(state) })), Date.now());
    ready = true;
    log(
      `Vigiando o canal "${guild.channels.cache.get(cfg.watchId)?.name}" (sem entrar na call). ` +
        `Limite: ${cfg.limitMin} min com o som desativado.`,
    );
  } catch (err) {
    log('Erro ao iniciar:', err.message);
    process.exit(1);
  }
  setInterval(check, cfg.checkSec * 1_000);
});

client.on(Events.Error, (err) => log('Erro do cliente Discord:', err.message));
process.on('unhandledRejection', (err) => log('Erro não tratado:', err?.message ?? err));

function shutdown() {
  log('Encerrando...');
  client.destroy().finally(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

client.login(cfg.token);
