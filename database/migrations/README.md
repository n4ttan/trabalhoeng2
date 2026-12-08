# Implantação do módulo Encomendas

Este roteiro diferencia a preparação local de desenvolvimento da implantação em um banco existente. Nenhuma migration deve ser executada no banco original durante testes.

## Registro da ativação estrutural

Em 08/12/2026, após autorização explícita, foram aplicadas `001_reconciliar_base_condominios.sql`, `10_encomendas.sql` e `011_encomendas_fk_condominio.sql` ao schema `condominio`. Antes da aplicação foi criado e restaurado em clone isolado o dump `condominio_pre_encomendas_20261208_134605.sql` (SHA-256 `4D2A8122EF8C0224EE272605257AD5B6485CE395AE2C574A0531DF3E7E97D62D`). O clone aceitou as três migrations duas vezes. A verificação posterior encontrou as estruturas e FKs esperadas, sem conflitos; hashes e contagens de `usuarios`, `pedidos_sindico` e `mensagens` permaneceram iguais. Nenhuma encomenda, associação, conta ou condomínio foi criado. O dump e o schema de preflight foram mantidos.

A estrutura do banco está pronta. A ativação para moradores e síndicos ainda depende da confirmação dos vínculos reais de condomínio e bloco; o usuário existente continua sem associação. Não associe pessoas por inferência.

## Dependências do esquema

O módulo espera estas relações:

- `usuarios.id_condominio` referencia `condominios.id`.
- `usuarios.id_bloco` e `usuarios.id_condominio` formam uma FK composta para `blocos(id, id_condominio)`, impedindo bloco de outro condomínio.
- `gestores_condominios.usuario_id` referencia o síndico; `condominio_id` referencia o condomínio; `bloco_id` com `condominio_id` referencia um bloco daquele mesmo condomínio. `bloco_id = NULL` representa acesso a todos os blocos do condomínio associado.
- `encomendas.id_condominio` referencia o condomínio; `(id_morador, id_condominio)` referencia `(usuarios.id, usuarios.id_condominio)`; `registrado_por` referencia o usuário que registrou.
- Moradores destinatários precisam de perfil `MORADOR`, status `APROVADO` e associações explícitas de condomínio, bloco e unidade. Unidade é texto em `usuarios.unidade`; não existe tabela de unidades.

As migrations não preenchem associações de usuários existentes. O ENUM mantém os perfis existentes compatíveis (`ADMIN_PLATAFORMA`, `CANDIDATO`, `SINDICO`, `MORADOR`) e acrescenta os valores ainda usados pelo código (`USUARIO`, `ADMIN`). A execução deve parar se a auditoria encontrar outros valores ou colunas incompatíveis.

A migration 001 é para um esquema legado compatível que já tenha `usuarios` e `pedidos_sindico`; ela não é um bootstrap de banco vazio. Em schema sem essas tabelas, o preflight falha antes de criar objetos. Uma instalação limpa precisa de um bootstrap separado e revisado, que ainda não faz parte desta entrega.

O verificador também compara tipos inteiros, colunas referenciadas, chaves compostas e regras `ON DELETE`. Se encontrar FK homônima com regra diferente de uma versão anterior, pare: 001/011 não a substituem silenciosamente. Esse caso requer uma migration corretiva própria e uma revisão de impacto antes de DDL.

## Desenvolvimento isolado

Pré-requisitos: MySQL local disponível, dependências do backend instaladas, `.env` local configurado e o backup completo em `database/backups/condominio_completo_pre_migrations_20261208T033640Z.sql`.

```powershell
cd backend
npm run test:encomendas:isolated
```

O script cria um schema novo `morada_dev_encomendas_*`, recusa nomes já existentes, restaura nele uma cópia do arquivo de backup indicado no script sem executar `DROP TABLE`, aplica somente 001, `10_encomendas.sql` e 011, cria contas de teste e executa login, API, permissões e verificações de FK. Mantém o schema de teste após terminar. Ele não se conecta ao banco definido em `DB_NAME`; usa o dump arquivado e, portanto, não certifica alterações feitas no banco depois da data desse backup.

As contas de teste criadas neste schema usam a senha compartilhada `Senha@123`. Incluem as seis contas Flores/Vale, uma conta `ADMIN`, uma `ADMIN_PLATAFORMA` e duas contas auxiliares para testar gestão de múltiplos condomínios e escopo de bloco. Não reutilize estas credenciais em outro ambiente.

O script depende de permissão local para criar um schema de teste. Se o MySQL não estiver local ou o schema já existir, ele interrompe; não apaga o alvo existente.

## Procedimento para ativação de vínculos e novos schemas

Antes do primeiro DDL, a migration 001 exige `usuarios` e `pedidos_sindico` com suas colunas-base, IDs `INT` assinados e uma das definições conhecidas de `usuarios.perfil`. Se a estrutura divergir, ela para sem modificar o schema. Uma instalação vazia ainda precisa de um bootstrap separado, que não faz parte desta entrega.

Este procedimento cobre a associação futura das contas no schema `condominio` e a instalação em outros schemas aprovados. As migrations já foram aplicadas em `condominio`; não as execute ali de novo como etapa de ativação de contas. Use exatamente o mesmo schema aprovado em cada etapa. Se qualquer verificação falhar, pare e preserve o banco para análise.

1. Confirme por escrito o nome do schema alvo. Confira `SELECT DATABASE()` antes de cada comando; não considere o valor de `DB_NAME` no `.env` como confirmação do alvo.
2. Gere um dump completo (`mysqldump --single-transaction --routines --triggers --events --hex-blob --databases <schema>`), salve fora do repositório, valide tamanho e hash, e restaure em schema isolado novo. Não continue sem prova de restauração.
3. Rode `node backend/scripts/verificar_estrutura_encomendas.js` em modo somente leitura contra o alvo. Revise tipos, perfil completo, dados órfãos, duplicidades, FKs, índices e regras `ON DELETE`. Faça o preflight da migration 001 em cópia da versão atual do banco.
4. Após autorização específica para esse banco, aplique `001_reconciliar_base_condominios.sql`. A migration não cadastra condomínios/blocos nem associa usuários.
5. Somente com informação confirmada pelo responsável, localize ou cadastre condomínios e blocos e associe os moradores e síndicos. Crie vínculos em `gestores_condominios`; `bloco_id NULL` dá ao síndico acesso a todos os blocos daquele condomínio, então só use com autorização explícita. Não infira associações a partir de nome, e-mail ou unidade.
6. Repita as verificações de vínculos e isolamento. Se faltar qualquer dado, pare antes de ativar o módulo para essas contas.
7. Aplique `database/10_encomendas.sql` no mesmo alvo e confira estrutura, índices e FKs.
8. Verifique que nenhuma encomenda existente aponta para morador de outro condomínio; então aplique `011_encomendas_fk_condominio.sql`. Não corrija registros automaticamente se a FK falhar.
9. Rode novamente o diagnóstico e testes de integração com contas aprovadas para esse ambiente. Não crie contas de teste automaticamente em produção.
10. Só então publique/reinicie backend e frontend; valide login, escopos de síndico, consulta do morador, cadastro e retirada. Registre evidências e mantenha backup e schema de restauração.

Para executar comandos SQL, passe o schema explicitamente com `mysql --database=<schema_aprovado>`. Nunca execute `schema.sql`, `2_schema.sql`, migration `002` ou o seed de desenvolvimento nesse procedimento.

## Ordem futura em um banco existente

Esta sequência é uma proposta técnica, não uma autorização para alterar um banco:

1. Gerar e validar um backup completo; guardar o arquivo fora do controle de versão e confirmar uma restauração em outro schema.
2. Executar `backend/scripts/verificar_estrutura_encomendas.js` em modo somente leitura. Resolver divergências manualmente antes de qualquer DDL.
3. Revisar os tipos, perfis, nomes repetidos, FKs, índices e relações condomínio/bloco existentes. Não inferir vínculo de morador ou síndico com base em texto ou e-mail.
4. Com autorização específica, aplicar `001_reconciliar_base_condominios.sql` apontando explicitamente para o banco aprovado. A migration não cria condomínios/blocos nem associa usuários.
5. Criar ou localizar os condomínios e blocos corretos e associar cada morador e síndico explicitamente. Registrar a gestão em `gestores_condominios`; `bloco_id NULL` significa todos os blocos daquele condomínio.
6. Rodar novamente o verificador e confirmar que não há vínculos de bloco fora do condomínio.
7. Aplicar `database/10_encomendas.sql` no mesmo banco aprovado.
8. Conferir destinatários existentes e aplicar `011_encomendas_fk_condominio.sql`. A FK composta deve falhar se encontrar associação incompatível; não corrija linhas automaticamente.
9. Executar testes de integração com contas de teste aprovadas e validar novamente tabelas, constraints e permissões.

Use uma migration por vez, confira o resultado após cada uma e mantenha backup e evidências. MySQL pode confirmar DDL implicitamente; não conte com rollback transacional.

## Exclusões e histórico

As FKs de bloco, condomínio, morador e associação de gestão usam `RESTRICT` para impedir que uma exclusão apague vínculos ou histórico de encomendas. A FK `registrado_por` usa `SET NULL`, preservando a encomenda se o usuário registrador deixar de existir. A única cascata nova é a remoção da linha de associação de gestão quando o próprio usuário gestor for removido; ela não se estende a encomendas.

## Fora do escopo

- Não execute `database/schema.sql` nem `database/2_schema.sql`: são scripts legados com `DROP DATABASE`.
- `002_tabelas_areas_existentes.sql` cria estruturas de reservas e reuniões; não é requisito de Encomendas e não faz parte desta ordem.
- Não execute o antigo `backend/scripts/criar_condominios_teste.js` para associar contas reais.
- Não use contas teste em produção nem altere senha, perfil ou condomínio de usuário existente para satisfazer o verificador.
