# Sistema de Gerenciamento de Condomínio

Sistema web para gerenciamento de condomínios, desenvolvido como projeto da disciplina de Engenharia de Software II.

## Tecnologias

### Frontend
- React
- Vite

### Backend
- Node.js
- Express

### Banco de Dados
- MySQL

## Arquitetura

O sistema utiliza uma arquitetura em camadas:

React → Express → Controller → Service → Repository → MySQL

## Estrutura do projeto

```text
projetocondominio/
├── backend/
│   ├── .env
│   ├── .gitignore
│   ├── package.json
│   ├── package-lock.json
│   └── src/
│       ├── controllers/
│       ├── repositories/
│       ├── services/
│       └── server.js
├── frontend/
├── database/
│   └── schema.sql
├── docs/
├── tests/
└── README.md
```

## Como rodar

Pré-requisitos: Node.js e MySQL local. Configure `backend/.env` com as credenciais locais e mantenha esse arquivo fora do Git.

**Não execute `database/schema.sql` ou `database/2_schema.sql` para instalar ou atualizar um banco existente.** São scripts legados com `DROP DATABASE`. Atualizações de estrutura devem seguir o roteiro incremental em [`database/migrations/README.md`](database/migrations/README.md), após backup validado e autorização para o banco alvo.

Para validar Encomendas sem tocar no banco configurado, restaure o backup verificado em um schema novo e isolado:

~~~powershell
cd backend
npm run test:encomendas:isolated
~~~

O comando cria um schema `morada_dev_encomendas_*`, aplica nele somente as migrations de base e Encomendas, semeia contas exclusivas de teste e deixa o schema disponível para inspeção. Exige MySQL local e permissão para criar schemas. Não execute o seed isolado apontando para produção.

Para subir os serviços depois de configurar o banco e aplicar as estruturas autorizadas:

~~~powershell
cd backend
npm install
node src/server.js
~~~

Em outro terminal:

~~~powershell
cd frontend
npm install
npm run dev
~~~

## Testes

Os testes Jest incluem testes unitários com mocks e alguns testes legados que podem abrir conexão MySQL. Não rode a suíte completa com `DB_NAME` apontando para produção. Para a validação local do módulo:

~~~powershell
cd backend
npm test -- --runInBand tests/incrementalMigrations.test.js tests/schemaDiagnostics.test.js tests/encomendaRepository.test.js tests/encomendaService.test.js tests/encomendaValidacao.test.js
npm run test:encomendas:isolated
~~~

O segundo comando cria e mantém um schema local novo a partir do backup; executa login/JWT, permissões e FKs. Ele não executa migrations no banco definido em `DB_NAME`.

## Encomendas e Correspondências

O backend fornece `GET /encomendas`, `GET /encomendas/moradores`, `GET /encomendas/:id`, `POST /encomendas` e `PATCH /encomendas/:id/retirada`. Síndicos são autorizados por `gestores_condominios` no backend e podem ter escopo de condomínio ou bloco. Moradores consultam e confirmam a retirada apenas das próprias encomendas; o nome registrado na confirmação vem do cadastro, não do corpo da requisição. `ADMIN` mantém acesso administrativo; `ADMIN_PLATAFORMA` não recebe permissão automática para este módulo.

O esquema exige `condominios`, `blocos`, `usuarios.id_condominio`, `usuarios.id_bloco` e `gestores_condominios`. Blocos são validados em conjunto com o condomínio por FKs compostas. `usuarios.unidade` é texto; o projeto não mantém tabela própria de unidades. Consulte o [roteiro de migrations](database/migrations/README.md) antes de qualquer integração com banco existente.

## Cadastro de morador com validação de e-mail (KAN-22)

O morador se cadastra em `/morador/cadastro`, recebe um código de 6 dígitos por e-mail e só depois fica aguardando a aprovação do síndico.

| Método | Rota | Corpo | O que faz |
|--------|------|-------|-----------|
| POST | `/usuarios/moradores` | nome, email, senha, unidade | Cria o morador (perfil fixo MORADOR) e envia o código |
| POST | `/usuarios/validar-email` | email, codigo | Valida o código e passa o cadastro para PENDENTE_APROVACAO |
| POST | `/usuarios/reenviar-codigo` | email | Gera e envia um novo código |

Regras: o código tem 6 dígitos e vale 15 minutos; são permitidas 5 tentativas erradas por código; o reenvio só é aceito 60 segundos depois do último código.

Estados do cadastro (`status_cadastro`): AGUARDANDO_EMAIL → PENDENTE_APROVACAO → APROVADO ou REJEITADO.

O e-mail é enviado pela API do Brevo (variáveis `EMAIL_USER` e `BREVO_API_KEY`). O cadastro de candidato continua em `POST /usuarios`, que só aceita o perfil CANDIDATO.

## Gestão do projeto

- Quadro Kanban (GitHub Projects): https://github.com/users/n4ttan/projects/3
- Quadro Jira: https://trabalhoeng2.atlassian.net/jira/software/projects/KAN/boards/2

## Pendências conhecidas

- Autenticação e autorização nas rotas do síndico (aprovar, rejeitar, listar pendentes) e na exclusão de usuários.
- Link "já tenho um código" na tela de validação de e-mail.
- Limite de frequência por IP nas rotas que enviam e-mail.
