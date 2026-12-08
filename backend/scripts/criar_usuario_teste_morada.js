// Cria a conta de teste Morada apenas quando o e-mail ainda não está cadastrado.
// Uso restrito: schema local morada_dev_encomendas_* com MORADA_ISOLATED_DB=1.
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');
const envPath = path.join(__dirname, '..', '.env');
const configuredEnv = fs.existsSync(envPath) ? dotenv.parse(fs.readFileSync(envPath)) : {};
dotenv.config({ path: envPath });

const bcrypt = require('bcrypt');
const mysql = require('mysql2/promise');

const CONTA_TESTE = {
  nome: 'Usuário de Teste Morada',
  email: 'usuario@gmail.com',
  senha: 'admin123456',
  perfil: 'ADMIN_PLATAFORMA',
  status: 'APROVADO'
};

function validarBancoIsolado() {
  const database = process.env.DB_NAME || '';
  const host = process.env.DB_HOST || 'localhost';
  const sourceDatabase = configuredEnv.DB_NAME || 'condominio';
  if (process.env.MORADA_ISOLATED_DB !== '1' ||
      !/^morada_dev_encomendas_[a-z0-9_]+$/.test(database) || database === sourceDatabase ||
      !['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error('Recusado: contas de teste só podem ser criadas em schema local morada_dev_encomendas_* isolado.');
  }
}

async function criarContaTeste() {
  validarBancoIsolado();
  const conexao = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'condominio'
  });

  try {
    const [existentes] = await conexao.execute(
      'SELECT id FROM usuarios WHERE email = ? LIMIT 1',
      [CONTA_TESTE.email]
    );

    if (existentes.length > 0) {
      console.log(`A conta ${CONTA_TESTE.email} já existe; nenhum dado foi alterado.`);
      return;
    }

    const [colunas] = await conexao.execute(
      `SELECT COLUMN_NAME, COLUMN_TYPE
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios'`
    );
    const porNome = new Map(colunas.map((coluna) => [coluna.COLUMN_NAME, coluna.COLUMN_TYPE]));
    const obrigatorias = ['nome', 'email', 'senha', 'perfil', 'status_cadastro'];
    const ausentes = obrigatorias.filter((coluna) => !porNome.has(coluna));
    if (ausentes.length > 0) {
      throw new Error(`A tabela usuarios não possui os campos usados pelo login: ${ausentes.join(', ')}.`);
    }
    if (!porNome.get('perfil').includes(`'${CONTA_TESTE.perfil}'`)) {
      throw new Error(
        `O perfil ${CONTA_TESTE.perfil} não está permitido no enum atual de usuarios.perfil. ` +
        'Para respeitar a estrutura existente, o script não altera a tabela e não criou a conta.'
      );
    }

    const hash = await bcrypt.hash(CONTA_TESTE.senha, 10);
    await conexao.execute(
      `INSERT INTO usuarios (nome, email, senha, perfil, status_cadastro)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE id = id`,
      [CONTA_TESTE.nome, CONTA_TESTE.email, hash, CONTA_TESTE.perfil, CONTA_TESTE.status]
    );

    const [criada] = await conexao.execute(
      'SELECT senha, perfil, status_cadastro FROM usuarios WHERE email = ? LIMIT 1',
      [CONTA_TESTE.email]
    );
    if (
      criada.length !== 1 ||
      !(await bcrypt.compare(CONTA_TESTE.senha, criada[0].senha)) ||
      criada[0].perfil !== CONTA_TESTE.perfil ||
      criada[0].status_cadastro !== CONTA_TESTE.status
    ) {
      throw new Error('Não foi possível confirmar a conta de teste no banco.');
    }

    console.log(`Conta de teste criada e validada: ${CONTA_TESTE.email} (${CONTA_TESTE.perfil}, ${CONTA_TESTE.status}).`);
  } finally {
    await conexao.end();
  }
}

criarContaTeste().catch((erro) => {
  console.error(`Falha ao criar conta de teste: ${erro.message}`);
  process.exitCode = 1;
});
