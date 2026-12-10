# V8 — Senhas, desbloqueio e auditoria

## O que entrou
1. **Redefinição de senha pelo administrador (sem e-mail)**: gera uma senha temporária; a pessoa é obrigada a trocá-la no primeiro acesso.
2. **Alterar a própria senha** (menu → *Alterar senha*).
3. **Desbloqueio** de quem foi travado por muitas tentativas de login.
4. **Comando de emergência** para o administrador que esqueceu a senha ou ficou bloqueado e não tem outro admin: `npm run admin:reset`.
5. **Tela de Auditoria** (só administrador), com filtros, busca, paginação e exportação.

## Como usar

### Redefinir a senha de alguém (administrador)
**Usuários → editar o usuário → Redefinir senha.** O sistema mostra a senha temporária (ex.: `Kd7m-Qx3P-wR9t`) **uma única vez**, com botão *Copiar*. Passe-a pessoalmente ou por um canal seguro.
- A senha antiga deixa de valer e a pessoa é **desconectada de todos os aparelhos**.
- No primeiro acesso ela só consegue abrir a tela **Defina uma nova senha**; o resto do sistema fica bloqueado até trocar.
- A redefinição também **desbloqueia** o login.
- Senhas digitadas pelo admin ao **criar** ou **editar** um usuário também são temporárias.

### Trocar a própria senha
Menu → **Alterar senha** (pede a senha atual). Regras: mínimo 8 caracteres, diferente da atual, sem o nome de usuário e fora de uma lista de senhas comuns (`12345678`, `senha123`, `password`...). Ao trocar, **os outros aparelhos são desconectados** (este continua logado).

### Desbloquear alguém
Na lista de **Usuários** aparecem as etiquetas *Bloqueado por tentativas* ou *N falha(s) de login*. Em **editar → Desbloquear**. O histórico das falhas **não é apagado**: a contagem recomeça e o desbloqueio fica registrado.

### Esqueci a senha do administrador (emergência)
No computador com acesso ao projeto e ao `.env.local` (quem tem a `DATABASE_URL` tem permissão para isto):
```powershell
npm run admin:reset
```
Usa o usuário `ADMIN_USERNAME` (ou `admin`). Para outro usuário: `npm run admin:reset -- --usuario=maria`. Mostra uma senha temporária **uma vez**, desbloqueia, derruba sessões antigas e, se o administrador estiver desativado, reativa. Fica registrado na auditoria (*Senha redefinida por linha de comando*).

### Auditoria
Menu **Auditoria**. Mostra quem fez o quê e quando, com etiquetas de cor: cinza (rotina), amarelo (atenção), vermelho (crítico: cancelamentos, remoção de item enviado, ajuste de estoque, desbloqueios, redefinição de senha). Filtros: período, ação, usuário e busca livre (usuário, nº da venda, IP...). Botão de exportar (CSV/Excel). Só administrador vê e exporta.

## Segurança
- **Troca obrigatória é imposta no servidor**, não só na tela: com senha temporária, *todas* as ações (inclusive as de administrador) são recusadas com "Troque sua senha para continuar" até a troca.
- **Sessões**: o cookie guarda só o id e a hora de emissão; trocar ou redefinir a senha invalida qualquer sessão mais antiga (útil contra cookie roubado).
- **A senha temporária nunca é gravada** na auditoria nem em log (só o hash). A tela de auditoria não exibe hashes nem senhas.
- Trocar a senha também tem limite de tentativas (6 erros da senha atual em 15 min).
- Textos da auditoria são escapados (sem injeção de HTML), e os filtros ignoram valores inválidos.

## Banco de dados
**Migração `0004_senha_temporaria`**: `users.must_change_password` (boolean, padrão `false`) e `users.password_changed_at` (timestamp). Usuários existentes não mudam.

## Testes
147 no total (+42 nesta versão): redefinição, bloqueio total com senha temporária, sessão antiga derrubada, regras de senha, limite de tentativas, desbloqueio (e que o histórico permanece), recuperação de emergência, auditoria (filtros, parâmetros maliciosos, XSS, ausência de senhas/hashes, permissões e exportação). Validado por **mutação**: sem a revogação de sessões ou sem o desbloqueio, os testes correspondentes falham.

## Limites
- **A senha temporária é vista pelo administrador** (ele a repassa). Por isso o primeiro acesso exige troca imediata. Sem e-mail, não existe "esqueci minha senha" automático para o próprio usuário: ele pede ao administrador.
- Se o **único** administrador esquecer a senha, a saída é o comando `npm run admin:reset` (precisa de acesso ao projeto). O comando é um invólucro fino sobre a mesma lógica testada, mas **não foi executado contra um banco Neon real** aqui: rode uma vez em um banco de teste antes de depender dele.
- Bloquear por tentativas pode ser usado para travar alguém de propósito por 15 minutos; o administrador desbloqueia em um clique.
- A tabela de auditoria cresce sem limite; para clientes de alto volume, considere exportar e arquivar periodicamente (o backup já a inclui).

## Como atualizar
1. Copie o código por cima (`npm install` não é necessário; nenhuma dependência nova).
2. **Rode `npm run db:migrate`** (migração `0004`). Sem ela, o login falha com `column "must_change_password" does not exist`.
3. Reinicie o servidor.
