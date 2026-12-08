// Cria os usuários de teste do Residencial Vista do Vale sem alterar contas existentes.
// Uso restrito: schema local morada_dev_encomendas_* com MORADA_ISOLATED_DB=1.
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');
const envPath = path.join(__dirname, '..', '.env');
const configuredEnv = fs.existsSync(envPath) ? dotenv.parse(fs.readFileSync(envPath)) : {};
dotenv.config({ path: envPath });

const bcrypt = require('bcrypt');
const mysql = require('mysql2/promise');

const NOME_CONDOMINIO = 'Residencial Vista do Vale';
const USUARIOS = [
  {
    nome: 'Beatriz Síndica Vale',
    email: 'sindica.vale@morada.com',
    senha: 'Senha@123',
    perfil: 'SINDICO',
    tipo: 'sindica'
  },
  {
    nome: 'Lucas Morador',
    email: 'lucas.vale@morada.com',
    senha: 'Senha@123',
    perfil: 'MORADOR',
    bloco: 'Bloco 1',
    unidade: '301'
  },
  {
    nome: 'Camila Moradora',
    email: 'camila.vale@morada.com',
    senha: 'Senha@123',
    perfil: 'MORADOR',
    bloco: 'Bloco 2',
    unidade: '402'
  }
];

function garantir(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
}

function validarBancoIsolado() {
  const database = process.env.DB_NAME || '';
  const host = process.env.DB_HOST || 'localhost';
  const sourceDatabase = configuredEnv.DB_NAME || 'condominio';
  garantir(
    process.env.MORADA_ISOLATED_DB === '1' &&
      /^morada_dev_encomendas_[a-z0-9_]+$/.test(database) && database !== sourceDatabase &&
      ['localhost', '127.0.0.1', '::1'].includes(host),
    'Recusado: contas de teste só podem ser criadas em schema local morada_dev_encomendas_* isolado.'
  );
}

async function executar() {
  validarBancoIsolado();
  const conexao = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'condominio'
  });

  try {
    const [tabelas] = await conexao.execute(
      `SELECT TABLE_NAME FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME IN ('usuarios', 'condominios', 'blocos', 'gestores_condominios')`
    );
    const disponiveis = new Set(tabelas.map((linha) => linha.TABLE_NAME));
    const necessarias = ['usuarios', 'condominios', 'blocos', 'gestores_condominios'];
    const ausentes = necessarias.filter((tabela) => !disponiveis.has(tabela));
    garantir(
      ausentes.length === 0,
      `O banco ${process.env.DB_NAME || 'condominio'} não contém as tabelas necessárias: ${ausentes.join(', ')}. ` +
      'Nenhum dado foi alterado.'
    );

    await conexao.beginTransaction();

    const [condominios] = await conexao.execute(
      'SELECT id, sindico_responsavel FROM condominios WHERE nome = ? FOR UPDATE',
      [NOME_CONDOMINIO]
    );
    garantir(
      condominios.length === 1,
      `Era esperado encontrar exatamente um condomínio chamado "${NOME_CONDOMINIO}"; encontrados: ${condominios.length}. Nenhum dado foi alterado.`
    );
    const condominioId = condominios[0].id;

    const blocosPorNome = new Map();
    for (const nome of ['Bloco 1', 'Bloco 2']) {
      const [blocos] = await conexao.execute(
        'SELECT id, nome, id_condominio FROM blocos WHERE nome = ? AND id_condominio = ? FOR UPDATE',
        [nome, condominioId]
      );
      garantir(
        blocos.length === 1,
        `Era esperado encontrar exatamente um "${nome}" dentro de "${NOME_CONDOMINIO}"; encontrados: ${blocos.length}. Nenhum dado foi alterado.`
      );
      blocosPorNome.set(nome, blocos[0]);
    }

    const existentesPorEmail = new Map();
    for (const usuario of USUARIOS) {
      const [existentes] = await conexao.execute(
        `SELECT id, nome, email, senha, perfil, id_condominio, id_bloco, bloco, unidade, status_cadastro
         FROM usuarios WHERE email = ? FOR UPDATE`,
        [usuario.email]
      );
      garantir(
        existentes.length <= 1,
        `Há mais de uma conta com ${usuario.email}. Nenhum dado foi alterado.`
      );
      if (existentes.length === 1) existentesPorEmail.set(usuario.email, existentes[0]);
    }

    const sindicaExistente = existentesPorEmail.get(USUARIOS[0].email);
    if (sindicaExistente) {
      const senhaCorreta = await bcrypt.compare(USUARIOS[0].senha, sindicaExistente.senha);
      garantir(
        sindicaExistente.nome === USUARIOS[0].nome &&
          sindicaExistente.perfil === 'SINDICO' &&
          Number(sindicaExistente.id_condominio) === Number(condominioId) &&
          sindicaExistente.status_cadastro === 'APROVADO' && senhaCorreta,
        `A conta existente ${USUARIOS[0].email} não corresponde aos dados pedidos; ela foi preservada e nenhuma alteração foi feita.`
      );
      garantir(
        condominios[0].sindico_responsavel == null ||
          Number(condominios[0].sindico_responsavel) === Number(sindicaExistente.id),
        `O condomínio já aponta para outro síndico. A conta e o condomínio foram preservados; nenhuma alteração foi feita.`
      );
    } else {
      garantir(
        condominios[0].sindico_responsavel == null,
        'O condomínio já tem um síndico responsável diferente. Nenhum dado foi alterado.'
      );
    }

    for (const usuario of USUARIOS.slice(1)) {
      const existente = existentesPorEmail.get(usuario.email);
      if (!existente) continue;
      const senhaCorreta = await bcrypt.compare(usuario.senha, existente.senha);
      const bloco = blocosPorNome.get(usuario.bloco);
      garantir(
        existente.nome === usuario.nome &&
          existente.perfil === 'MORADOR' &&
          Number(existente.id_condominio) === Number(condominioId) &&
          Number(existente.id_bloco) === Number(bloco.id) &&
          existente.bloco === usuario.bloco &&
          String(existente.unidade) === usuario.unidade &&
          existente.status_cadastro === 'APROVADO' && senhaCorreta,
        `A conta existente ${usuario.email} não corresponde ao condomínio, bloco, unidade ou credenciais pedidos; ela foi preservada e nenhuma alteração foi feita.`
      );
    }

    const [gestoes] = await conexao.execute(
      'SELECT condominio_id FROM gestores_condominios WHERE usuario_id = ? FOR UPDATE',
      [sindicaExistente?.id || -1]
    );
    garantir(
      gestoes.every((gestao) => Number(gestao.condominio_id) === Number(condominioId)),
      'A síndica existente já tem gestão de outro condomínio. Nenhum dado foi alterado.'
    );

    const ids = new Map();
    for (const usuario of USUARIOS) {
      const existente = existentesPorEmail.get(usuario.email);
      if (existente) {
        ids.set(usuario.email, existente.id);
        continue;
      }

      const hash = await bcrypt.hash(usuario.senha, 10);
      let valores;
      let sql;
      if (usuario.tipo === 'sindica') {
        sql = `INSERT INTO usuarios (nome, email, senha, perfil, id_condominio, status_cadastro)
               VALUES (?, ?, ?, ?, ?, 'APROVADO')`;
        valores = [usuario.nome, usuario.email, hash, usuario.perfil, condominioId];
      } else {
        const bloco = blocosPorNome.get(usuario.bloco);
        sql = `INSERT INTO usuarios
                 (nome, email, senha, perfil, id_condominio, id_bloco, bloco, unidade, status_cadastro)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'APROVADO')`;
        valores = [usuario.nome, usuario.email, hash, usuario.perfil, condominioId, bloco.id, usuario.bloco, usuario.unidade];
      }
      const [resultado] = await conexao.execute(sql, valores);
      ids.set(usuario.email, resultado.insertId);
    }

    const sindicaId = ids.get(USUARIOS[0].email);
    if (condominios[0].sindico_responsavel == null) {
      const [resultado] = await conexao.execute(
        'UPDATE condominios SET sindico_responsavel = ? WHERE id = ? AND sindico_responsavel IS NULL',
        [sindicaId, condominioId]
      );
      garantir(resultado.affectedRows === 1, 'Não foi possível vincular a síndica ao condomínio sem substituir um vínculo existente.');
    }

    const [gestaoExistente] = await conexao.execute(
      `SELECT id FROM gestores_condominios
       WHERE usuario_id = ? AND condominio_id = ? AND bloco_id IS NULL FOR UPDATE`,
      [sindicaId, condominioId]
    );
    if (gestaoExistente.length === 0) {
      await conexao.execute(
        'INSERT INTO gestores_condominios (usuario_id, condominio_id, bloco_id) VALUES (?, ?, NULL)',
        [sindicaId, condominioId]
      );
    }

    await conexao.commit();
    console.log(`Usuários do ${NOME_CONDOMINIO} verificados/criados; vínculo de gestão da síndica confirmado.`);
    for (const usuario of USUARIOS) console.log(`${usuario.perfil}: ${usuario.email}`);
  } catch (erro) {
    try { await conexao.rollback(); } catch (_) { /* conexão pode não estar em transação */ }
    throw erro;
  } finally {
    await conexao.end();
  }
}

executar().catch((erro) => {
  console.error(`Criação interrompida: ${erro.message}`);
  process.exitCode = 1;
});
