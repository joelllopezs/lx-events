# Backup e recuperação

Dados de venda e caixa não podem ser perdidos. Há **duas camadas**, e vale ter as duas:

1. **Restauração instantânea do Neon** (volta o banco a um momento recente).
2. **Backup próprio** (`npm run db:backup`): arquivos seus, fora do Neon, para o pior caso.

## 1. Restauração instantânea do Neon

Permite devolver o banco a qualquer momento dentro da **janela de histórico**, que depende do plano:

| Plano | Janela padrão | Máximo |
|---|---|---|
| Free | 6 horas | 6 horas |
| Launch | 1 dia | 7 dias |
| Scale | 1 dia | 30 dias |

(Valores da documentação do Neon em dez/2026; confirme na página de planos antes de contratar.)

**O que isso significa na prática**
- No plano **Free**, só dá para voltar até **6 horas**. Um erro percebido no dia seguinte **não** tem volta por aqui. Para cliente que paga, use plano pago e **aumente a janela para 7 dias** (Console do Neon → seu projeto → *Settings → Instant restore*).
- Restaurar **no mesmo banco** (em cima do atual) é destrutivo: o que foi feito depois do ponto escolhido é perdido. Prefira restaurar para um **novo branch** do Neon, conferir os dados e só depois trocar a `DATABASE_URL` do sistema.

## 2. Backup próprio

### Gerar
Na pasta do projeto (com o `.env.local` apontando para o banco que quer proteger):
```powershell
npm run db:backup
```
Cria `backups\AAAA-MM-DD_HH-MM-SS\` com um arquivo por tabela e o `manifest.json` (contagem e SHA-256 de cada arquivo). O backup é uma **foto consistente** de um único instante, mesmo com o sistema em uso. Não precisa instalar `pg_dump`.

### Agendar no Windows (todo dia às 23:30)
```powershell
mkdir backups
schtasks /Create /SC DAILY /ST 23:30 /TN "Backup PDV" /TR "cmd /c cd /d C:\J\PDV\lx-events\lx-events && npm run db:backup >> backups\log.txt 2>&1"
```
O computador precisa estar ligado nesse horário. Confira `backups\log.txt` de vez em quando.

### Onde guardar
- **Copie a pasta `backups` para fora do computador** (Google Drive/OneDrive/HD externo). Backup só na mesma máquina não é backup.
- O backup contém **vendas e hashes de senha** dos usuários: trate como dado sensível (pasta protegida; se for para a nuvem, compacte com senha). A pasta `backups/` já está no `.gitignore`: **nunca envie ao git**.
- Sugestão de retenção: 7 diários + 4 semanais + 3 mensais. Apague o resto.

### Conferir sem restaurar
```powershell
npm run db:restore -- backups\2026-12-09_23-30-00 --so-verificar
```
Confere se os arquivos estão íntegros (checksums e contagens). Não toca em nenhum banco.

## 3. Restaurar (ensaio mensal e emergência)

A restauração **só roda em banco novo e vazio, já migrado**. Ela se recusa a sobrescrever ou misturar dados, e é "tudo ou nada": se algo falhar, nada é gravado.

1. No Neon, crie um **novo projeto ou branch** vazio e copie a connection string.
2. Coloque essa string em `DATABASE_URL` (no `.env.local`, ou só na janela do terminal).
3. Crie as tabelas:
   ```powershell
   npm run db:migrate
   ```
4. Restaure:
   ```powershell
   npm run db:restore -- backups\2026-12-09_23-30-00 --confirmo
   ```
   Sem `--confirmo` ele só mostra o destino e não altera nada.
5. Entre no sistema apontando para esse banco: o login e as vendas devem estar lá. Confira o dashboard e o último fechamento de caixa.
6. Em emergência real, troque a `DATABASE_URL` do deploy (Vercel) para o banco restaurado e publique de novo.

> **Faça o ensaio de restauração antes de entregar para o cliente e depois 1x por mês.** Backup que nunca foi restaurado é uma suposição.

## 4. Quando usar cada coisa

| Situação | O que fazer |
|---|---|
| Apagou/alterou algo por engano **há poucas horas** | Restauração instantânea do Neon para um novo branch; confira; troque a `DATABASE_URL` |
| Percebeu um problema **dias depois** | Plano Launch/Scale com janela maior, ou backup próprio (restaurar em banco novo e copiar só o que precisa) |
| Projeto/banco do Neon apagado ou indisponível por muito tempo | Backup próprio em um novo projeto |
| Suspeita de vazamento do backup | Troque a senha dos usuários (o backup tem hashes) e guarde melhor os arquivos |

## 5. O que o backup próprio cobre e o que não cobre
- **Cobre:** todas as tabelas do banco (usuários, produtos, estoque, movimentações, vendas, caixas, comandas, configurações, auditoria).
- **Não cobre:** código do sistema (está no git) e variáveis de ambiente (`SESSION_SECRET`, `DATABASE_URL`...). Guarde-as em um gerenciador de senhas; sem a `SESSION_SECRET` antiga só é preciso entrar de novo, nada se perde.
- **Teste automatizado:** `npm run test:backup` faz backup, restaura em um banco novo e compara o conteúdo tabela por tabela (hash), recusa arquivo adulterado e recusa banco com dados.
