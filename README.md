# Bot AFK do Bate-papo

Move para o canal **💤┊AFK** quem ficar **10 minutos com o som desativado**
(fone riscado) dentro do canal de voz **📢┊Bate-papo**.

Os outros canais de voz do servidor não são afetados, e o bot **não entra na
call**: ele só acompanha o estado de voz das pessoas pelo gateway do Discord.

> Por que não "10 minutos sem falar"? O Discord só informa a um bot quem está
> falando se o bot estiver dentro da chamada. Como a ideia é o bot ficar de
> fora, a regra usa o som desativado, que o Discord informa sem isso.

## Como funciona

- Quando alguém no Bate-papo desativa o som, começa a contar o tempo.
- Reativar o som, sair do canal ou trocar de canal zera a contagem.
- A cada 15 s o bot confere quem passou do limite e move para o AFK.
- Ao ligar, quem já estava com o som desativado começa a contar a partir dali.
- Antes de mover alguém, confere de novo que a pessoa ainda está no Bate-papo
  e com o som desativado.

## 1. Criar o bot no Discord

1. Acesse <https://discord.com/developers/applications> → **New Application**.
2. Em **Bot**: clique em **Reset Token** e copie o token (vai no `DISCORD_TOKEN`).
   Nenhum *Privileged Gateway Intent* é necessário.
3. Convide o bot para o servidor (troque `CLIENT_ID` pelo *Application ID*):

   ```
   https://discord.com/oauth2/authorize?client_id=CLIENT_ID&scope=bot&permissions=17826816
   ```

4. Garanta que o cargo do bot tenha, por permissão de canal:
   - no Bate-papo: **Ver canal** e **Mover membros**;
   - no AFK: **Ver canal** e **Conectar**.

   (No Acelera Dev, novos membros recebem o cargo *Não verificado*, que esconde
   os canais; por isso o cargo do bot tem essas permissões liberadas nos dois
   canais.)

## 2. Configurar

Copie `.env.example` para `.env` e preencha o `DISCORD_TOKEN`. Os IDs do
Acelera Dev (servidor, Bate-papo e AFK) já estão preenchidos.

| Variável | Padrão | O que é |
|---|---|---|
| `DISCORD_TOKEN` | — | Token do bot |
| `GUILD_ID` | — | ID do servidor |
| `WATCH_CHANNEL_ID` | — | Canal vigiado (Bate-papo) |
| `AFK_CHANNEL_ID` | — | Canal AFK |
| `AFK_MINUTES` | `10` | Minutos com o som desativado |
| `CHECK_INTERVAL_SECONDS` | `15` | Intervalo entre verificações |

## 3. Rodar

Requer Node.js 22.12 ou mais novo.

```bash
npm install
npm start
npm test   # testes da lógica
```

### No Railway

1. **New Project → Deploy from GitHub repo** e escolha este repositório.
2. Em **Variables**, crie as variáveis da tabela acima.
3. Não precisa de domínio nem porta: é um worker. Deixe o *App Sleeping* desligado.

Nos logs deve aparecer `Permissões OK.` e `Vigiando o canal "📢┊Bate-papo"`.
