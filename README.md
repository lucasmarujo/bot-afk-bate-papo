# Bot AFK do Bate-papo

Move para o canal **💤┊AFK** quem, dentro do canal de voz **📢┊Bate-papo**:

- passar **10 minutos sem falar**, ou
- ficar **10 minutos com o som desativado** (ensurdecido).

Os outros canais de voz do servidor não são afetados.

## Como funciona

O bot entra no Bate-papo mutado (nunca fala) e fica ouvindo só para saber
**quem** está transmitindo áudio. Ele não grava nem decodifica nada: cada pacote
de áudio que chega de alguém só zera o relógio de inatividade dessa pessoa.
A cada 15 s ele confere quem passou do limite e move para o AFK.

Regras de segurança:

- Se o bot cair da chamada, ele **não move ninguém** até reconectar, e ao
  reconectar todo mundo ganha um relógio novo (ele não ouviu ninguém enquanto
  esteve fora).
- Antes de mover alguém, confere de novo que a pessoa ainda está no Bate-papo.
- O bot ocupa 1 vaga no Bate-papo (limite 99).

## 1. Criar o bot no Discord

1. Acesse <https://discord.com/developers/applications> → **New Application**.
2. Em **Bot**: clique em **Reset Token** e copie o token (vai no `DISCORD_TOKEN`).
   Nenhum *Privileged Gateway Intent* é necessário.
3. Convide o bot para o servidor (troque `CLIENT_ID` pelo *Application ID*):

   ```
   https://discord.com/oauth2/authorize?client_id=CLIENT_ID&scope=bot&permissions=17826816
   ```

   Permissões pedidas: **Ver canais**, **Conectar** e **Mover membros**.

## 2. Configurar

Copie `.env.example` para `.env` e preencha o `DISCORD_TOKEN`. Os IDs do
Acelera Dev (servidor, Bate-papo e AFK) já estão preenchidos.

| Variável | Padrão | O que é |
|---|---|---|
| `DISCORD_TOKEN` | — | Token do bot |
| `GUILD_ID` | — | ID do servidor |
| `WATCH_CHANNEL_ID` | — | Canal vigiado (Bate-papo) |
| `AFK_CHANNEL_ID` | — | Canal AFK |
| `AFK_MINUTES` | `10` | Limite de inatividade |
| `CHECK_INTERVAL_SECONDS` | `15` | Intervalo entre verificações |
| `IGNORE_STREAMING` | `false` | `true` não move quem está com tela ou câmera ligada |

## 3. Rodar

Requer Node.js 22.12 ou mais novo.

```bash
npm install
npm start
npm test   # testes da lógica de inatividade
```

### No Railway

1. **New Project → Deploy from GitHub repo** e escolha este repositório.
2. Em **Variables**, crie as variáveis da tabela acima (pode colar o conteúdo
   do `.env` no *Raw Editor*).
3. Não precisa de domínio nem porta: é um worker. Deixe o *App Sleeping* desligado.

Nos logs deve aparecer `Ouvindo o canal "📢┊Bate-papo"`. Se aparecer
repetidamente `Não consegui conectar no áudio do canal em 30 s (rede UDP)`,
a rede de saída UDP da região do Railway não está chegando aos servidores de voz
do Discord: troque a região do serviço (Settings → Region) ou rode em uma VPS.
