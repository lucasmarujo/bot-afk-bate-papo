// Guarda, para cada pessoa no canal vigiado, desde quando ela está com o som
// desativado (ensurdecida). Não conhece nada do Discord: recebe IDs e
// timestamps, o que facilita testar.

export class DeafTracker {
  /** @param {number} limitMs tempo máximo com o som desativado antes de mover */
  constructor(limitMs) {
    this.limitMs = limitMs;
    /** @type {Map<string, number>} id -> desde quando está com o som desativado */
    this.deafSince = new Map();
  }

  /** Atualiza o estado de uma pessoa que está no canal vigiado. */
  update(id, deaf, now = Date.now()) {
    if (deaf) {
      if (!this.deafSince.has(id)) this.deafSince.set(id, now);
    } else {
      this.deafSince.delete(id);
    }
  }

  /** Pessoa saiu do canal vigiado. */
  leave(id) {
    this.deafSince.delete(id);
  }

  has(id) {
    return this.deafSince.has(id);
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
      this.update(id, deaf, now);
    }
    for (const id of [...this.deafSince.keys()]) {
      if (!ids.has(id)) this.deafSince.delete(id);
    }
  }

  /** IDs de quem já passou do limite com o som desativado. */
  due(now = Date.now()) {
    const out = [];
    for (const [id, since] of this.deafSince) {
      if (now - since >= this.limitMs) out.push(id);
    }
    return out;
  }
}
