# Roteiro de ensaio de campo

Objetivo: descobrir problemas **antes** do cliente. Faça este roteiro com 2 ou 3 aparelhos reais, na mesma rede/4G que será usada no evento, com a impressora do cliente. Leva cerca de 1 hora. Repita a cada cliente novo e depois de atualizações grandes.

**Como usar:** anote ✅ (passou), ❌ (falhou) ou ⚠️ (funcionou com ressalva) em cada linha, e descreva o que viu nos ❌ e ⚠️. Um ❌ nos itens marcados **(crítico)** impede a entrega.

## 0. Preparação
- [ ] Banco do cliente migrado (`npm run db:migrate`) e sistema publicado.
- [ ] Administrador criado. Crie também 1 gerente e 2 operadores (tela **Usuários**).
- [ ] 5 a 10 produtos com preço e estoque (use quantidades pequenas em 1 produto, por exemplo 3, para testar falta de estoque).
- [ ] **Configurações → Recibo e impressão** preenchido (nome, CNPJ/CPF, rodapé, largura do papel 58/80 mm).
- [ ] Aparelho A (computador/tablet do caixa), aparelho B e C (celulares), todos com login de usuários diferentes.
- [ ] Impressora térmica instalada e com papel. Imprima o **recibo de teste** (Configurações) e confira se o texto cabe no papel.

## 1. Acesso e permissões
| # | Teste | Esperado | Resultado |
|---|---|---|---|
| 1.1 | Login com senha errada 7 vezes seguidas (usuário de teste) | Bloqueia com a mensagem "Muitas tentativas" **(crítico)** | |
| 1.2 | Login do operador | Vê só: Dashboard, PDV, Vendas, Bonificações, Caixa (e Comandas, se ligado) | |
| 1.3 | Operador digita `/produtos` na barra de endereço | É levado para uma tela permitida, sem erro | |
| 1.4 | Gerente | Vê Produtos, Estoque, Movimentações; não vê Usuários nem Configurações | |
| 1.5 | Desativar um usuário logado em outro aparelho | Perde o acesso na próxima ação **(crítico)** | |
| 1.6 | Admin: *Usuários → Redefinir senha* de um operador | Mostra a senha temporária uma vez; o operador logado em outro aparelho é desconectado **(crítico)** | |
| 1.7 | Operador entra com a senha temporária | Só vê a tela "Defina uma nova senha"; ao trocar, entra no sistema | |
| 1.8 | Errar a senha 6 vezes e depois acertar | Bloqueado; admin clica em *Desbloquear* e o login volta a funcionar | |
| 1.9 | Menu *Auditoria* (admin) | Mostra as vendas, cancelamentos e logins do ensaio; nenhuma senha aparece | |
| 1.10 | `npm run admin:reset` em um banco de teste | Gera senha temporária e o admin consegue entrar e trocá-la | |

## 2. Caixa e venda no PDV
| # | Teste | Esperado | Resultado |
|---|---|---|---|
| 2.1 | Tentar vender sem caixa aberto | Mensagem clara pedindo para abrir o caixa | |
| 2.2 | Abrir o caixa com R$ 100,00 | Caixa aparece aberto | |
| 2.3 | Venda em **dinheiro** (recebido maior que o total) | Troco correto na tela e no recibo **(crítico)** | |
| 2.4 | Venda em **PIX**, **crédito** e **débito** | Registradas com a forma certa | |
| 2.5 | Dinheiro recebido menor que o total | Bloqueia com mensagem | |
| 2.6 | Vender mais do que o estoque do produto de 3 unidades | Bloqueia: "Estoque insuficiente" **(crítico)** | |
| 2.7 | Desconto (se ligado) e desconto de 100% | 100% é recusado | |
| 2.8 | Bonificação e degustação (com usuário permitido e com um não permitido) | Só o permitido consegue | |
| 2.9 | Confira o estoque dos produtos vendidos em **Estoque** e **Movimentações** | Saldos batem com o que foi vendido **(crítico)** | |

## 3. Impressão
| # | Teste | Esperado | Resultado |
|---|---|---|---|
| 3.1 | Botão **Recibo** ao concluir a venda | Abre a janela de impressão e imprime legível **(crítico)** | |
| 3.2 | Botão **Pedido** | Imprime número grande e itens, sem preços | |
| 3.3 | Ligar "impressão automática" e vender | Abre a impressão sozinha | |
| 3.4 | Reimprimir uma venda antiga (Vendas → Detalhes → Recibo) | Imprime igual | |
| 3.5 | Trocar para 58 mm e 80 mm | Texto cabe, sem cortar | |
| 3.6 | Imprimir pelo **celular** | Funciona (ou anote qual app/serviço de impressão foi necessário) | |

## 4. Cancelamento
| # | Teste | Esperado | Resultado |
|---|---|---|---|
| 4.1 | Operador tenta cancelar uma venda | Não tem o botão / é barrado | |
| 4.2 | Administrador cancela uma venda com motivo | Estoque volta; recibo sai "VENDA CANCELADA" **(crítico)** | |
| 4.3 | Clicar em cancelar duas vezes rápido | Cancela uma vez só | |

## 5. Comandas / mesas (somente se o cliente usar)
| # | Teste | Esperado | Resultado |
|---|---|---|---|
| 5.1 | Abrir "Mesa 1" e tentar abrir "mesa 1" de novo | Segunda é recusada | |
| 5.2 | Lançar itens pelo aparelho B e pelo C **ao mesmo tempo** na mesma mesa | Todos os itens aparecem, nada se perde | |
| 5.3 | **Enviar pedido** | Imprime só os itens novos, com o nome da mesa | |
| 5.4 | Garçom tenta remover item já enviado | É barrado; gerente consegue | |
| 5.5 | **Conta** (conferência) com taxa de serviço e divisão por 3 | Valores conferem | |
| 5.6 | Fechar a conta em dinheiro | Vira venda, recibo mostra "Comanda: Mesa 1" e a taxa **(crítico)** | |
| 5.7 | Clicar duas vezes em "Confirmar pagamento" | Uma venda só **(crítico)** | |
| 5.8 | Estoque só baixou ao fechar a conta? | Sim | |

## 6. Simultaneidade (2 aparelhos)
| # | Teste | Esperado | Resultado |
|---|---|---|---|
| 6.1 | Produto com 3 em estoque: aparelhos B e C vendem 2 unidades **no mesmo instante** | Uma venda passa, a outra recebe "Estoque insuficiente"; nunca fica negativo **(crítico)** | |
| 6.2 | Duas pessoas vendendo em paralelo por 5 minutos | Nenhum erro estranho; números de venda diferentes | |

## 7. Internet instável
| # | Teste | Esperado | Resultado |
|---|---|---|---|
| 7.1 | Ligar o modo avião no meio de uma venda e tentar concluir | Mensagem de erro, sem travar a tela | |
| 7.2 | Voltar a internet e conferir em **Vendas** antes de repetir. **Não mude o carrinho** antes de tentar de novo | A venda **não** pode aparecer duplicada **(crítico)** | |
| 7.3 | Internet lenta (4G fraco): concluir uma venda | Conclui sem duplicar, mesmo se clicar de novo | |
| 7.4 | Anote: quanto tempo a equipe leva para voltar a vender depois de uma queda? | Defina o plano B (anotar em papel e lançar depois) | |

## 8. Fechamento do caixa
| # | Teste | Esperado | Resultado |
|---|---|---|---|
| 8.1 | Fechar o caixa contando o dinheiro físico | "Esperado" = valor inicial + vendas em dinheiro **(crítico)** | |
| 8.2 | Diferença proposital (contar a menos) | Mostra a diferença em vermelho | |
| 8.3 | Depois de fechado, tentar vender / cancelar venda do caixa fechado | Bloqueado | |
| 8.4 | Exportar relatórios (CSV/Excel) e abrir no Excel | Abre sem erro; valores batem | |

## 9. Celular
- [ ] Todas as telas (Dashboard, PDV, Vendas, Produtos, Estoque, Caixa, Comandas) usáveis com uma mão, sem rolagem lateral.
- [ ] Botões grandes o bastante para tocar sem errar.
- [ ] Teclado numérico aparece nos campos de valor.
- [ ] Girar a tela não quebra o PDV.

## 10. Backup e monitoramento
- [ ] `npm run db:backup` gera a pasta com `manifest.json` (ver `docs/BACKUP-E-RECUPERACAO.md`).
- [ ] **Ensaio de restauração** feito em um banco novo (login funciona e vendas aparecem) **(crítico, 1x por cliente)**.
- [ ] `https://SEU-SITE/api/health` responde `{"status":"ok"...}` e o monitor de disponibilidade está configurado (ver `docs/MONITORAMENTO.md`).
- [ ] Sentry configurado e alerta chegando por e-mail (se usado).

## Critérios de aprovação
- **Aprovado para entregar:** todos os itens **(crítico)** em ✅ e nenhum ❌ sem plano de contorno.
- **Aprovado com ressalvas:** só ⚠️ em itens não críticos, com o cliente avisado.
- **Reprovado:** qualquer ❌ crítico. Corrija, publique e repita **só as seções afetadas** mais as seções 2, 6 e 8.

## Registro de problemas
| Data | Aparelho/navegador | O que aconteceu | Passo a passo para repetir | Prints | Resolvido? |
|---|---|---|---|---|---|
| | | | | | |
