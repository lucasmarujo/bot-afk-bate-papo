// Guarda, para cada pessoa no canal vigiado, quando ela falou pela última vez
// e desde quando está com o som desativado (ensurdecida).
// Não conhece nada do Discord: recebe IDs e timestamps, o que facilita testar.

export class InactivityTracker {
  /** @param {number} limitMs tempo máximo de inatividade antes de mover */
  constructor(limitMs) {
    this.limitMs = limitMs;
    /** @type {Map<string, { lastActive: number, deafSince: number | null }>} */
    this.users = new Map();
  }

  /** Pessoa entrou no canal: o relógio começa agora. */
  join(id, deaf, now = Date.now()) {
    this.users.set(id, { lastActive: now, deafSince: deaf ? now : null });
  }

  leave(id) {
    this.users.delete(id);
  }

  has(id) {
    return this.users.has(id);
  }

  /** Atualiza o estado de som desativado. Reativar o som conta como atividade. */
  setDeaf(id, deaf, now = Date.now()) {
    const u = this.users.get(id);
    if (!u) return;
    if (deaf && u.deafSince === null) u.deafSince = now;
    if (!deaf && u.deafSince !== null) {
      u.deafSince = null;
      u.lastActive = now;
    }
  }

  /** A pessoa falou (ou está falando) agora. */
  touch(id, now = Date.now()) {
    const u = this.users.get(id);
    if (u) u.lastActive = now;
  }

  /**
   * Zera o relógio de fala de todo mundo. Usado quando o bot (re)conecta,
   * porque enquanto ele estava fora não ouviu ninguém e não pode acusar AFK.
   */
  resetSpeaking(now = Date.now()) {
    for (const u of this.users.values()) u.lastActive = now;
  }

  /**
   * Alinha o rastreador com quem realmente está no canal agora
   * (rede de segurança caso algum evento do Discord se perca).
   * @param {{ id: string, deaf: boolean }[]} present
   */
  sync(present, now = Date.now()) {
    const ids = new Set();
    for (const { id, deaf } of present) {
      ids.add(id);
      if (!this.users.has(id)) this.join(id, deaf, now);
      else this.setDeaf(id, deaf, now);
    }
    for (const id of [...this.users.keys()]) {
      if (!ids.has(id)) this.users.delete(id);
    }
  }

  /** Quem já passou do limite, com o motivo. */
  due(now = Date.now()) {
    const out = [];
    for (const [id, u] of this.users) {
      if (u.deafSince !== null && now - u.deafSince >= this.limitMs) {
        out.push({ id, reason: 'som desativado' });
      } else if (now - u.lastActive >= this.limitMs) {
        out.push({ id, reason: 'sem falar' });
      }
    }
    return out;
  }
}
